const { chromium } = require('playwright');
const Logger = require('../../../utils/logger');

class Exec {
    async init(llm) {
        this.browser = null;
        this.page = null;
        this.llm = llm;

        await this._launch();
    }

    async execTestCase(testCase) {
        const elementXpathMapping = await this._elementToXpath(testCase.elements);

        for (const [index, step] of testCase.steps.entries()) {
            try {
                // Set input values
                for (const input of step.inputs || []) {
                    await this._setElementValue(input.element, input, elementXpathMapping);
                }

                // Trigger action
                if (step.action) {
                    await this._triggerEvent(step.action.element, step.action.action, elementXpathMapping);
                }

            } catch (error) {
                throw new Error(`Failed at step ${index + 1}: ${error.message}`, { cause: error });
            }
        }

        // Capture viewport HTML
        const html = await this._captureHtml();

        return html;
    }

    async _triggerEvent(elementId, eventName, elementXpathMapping) {
        const xpath = elementXpathMapping.find(item => item.element_id === elementId)?.xpath ?? null;
        if(!xpath) return;

        return await this.page.evaluate(({ xpath, eventName }) => {
            const result = document.evaluate(
                xpath,
                document,
                null,
                XPathResult.FIRST_ORDERED_NODE_TYPE,
                null
            );

            const el = result.singleNodeValue;

            if (!el) {
                throw new Error(`Element not found: ${xpath}`);
            }

            let evt;
            let dispatched = false;

            switch (eventName) {
                case 'click':
                    el.click();
                    dispatched = true;
                    break;

                case 'input':
                case 'change':
                case 'submit':
                case 'focus':
                case 'blur':
                    evt = new Event(eventName, {
                        bubbles: true,
                        cancelable: true
                    });
                    break;

                case 'keydown':
                case 'keyup':
                case 'keypress':
                    evt = new KeyboardEvent(eventName, {
                        bubbles: true,
                        cancelable: true
                    });
                    break;

                case 'mousedown':
                case 'mouseup':
                case 'mousemove':
                    evt = new MouseEvent(eventName, {
                        bubbles: true,
                        cancelable: true,
                        view: window
                    });
                    break;

                default:
                    evt = new Event(eventName, {
                        bubbles: true,
                        cancelable: true
                    });
            }

            if (evt && !dispatched) {
                el.dispatchEvent(evt);
            }

        }, { xpath, eventName });
    }

    async _setElementValue(elementId, input, elementXpathMapping) {
        const xpath = elementXpathMapping.find(item => item.element_id === elementId)?.xpath ?? null;
        if(!xpath) return;

        return await this.page.evaluate(({ xpath, input }) => {

            const result = document.evaluate(
                xpath,
                document,
                null,
                XPathResult.FIRST_ORDERED_NODE_TYPE,
                null
            );

            const uiElement = result.singleNodeValue;

            if (!uiElement) {
                throw new Error(`Element not found: ${xpath}`);
            }

            if (uiElement.type === 'radio' || uiElement.type === 'checkbox') {
                const value = String(input.value).toLowerCase();

                if (value === 'true' || value === 'false') {
                    uiElement.checked = value === 'true';
                } else {
                    uiElement.checked = input.value == uiElement.value;
                }

            } else if (uiElement.matches('input, textarea, select')) {
                let prototype = Object.getPrototypeOf(uiElement);
                let descriptor;

                while (prototype && !descriptor) {
                    descriptor = Object.getOwnPropertyDescriptor(
                        prototype,
                        'value'
                    );

                    prototype = Object.getPrototypeOf(prototype);
                }

                if (descriptor?.set) {
                    descriptor.set.call(uiElement, input.value);
                } else {
                    uiElement.value = input.value;
                }

            } else {
                throw new Error(`Element does not support value: ${xpath}`);
            }

            uiElement.dispatchEvent(
                new Event('input', { bubbles: true })
            );

            uiElement.dispatchEvent(
                new Event('change', { bubbles: true })
            );

        }, { xpath, input });
    }

    async _launch() {
        this.browser = await chromium.launch({
            headless: false
        });

        const context = await this.browser.newContext();
        this.page = await context.newPage();

        return this;
    }

    async navigate(url) {
        if (!this.page) {
            throw new Error('WebEngine is not launched. Call launch() first.');
        }

        await this.page.goto(url, {
            waitUntil: 'domcontentloaded',
            timeout: 60000
        });

        // Wait for the page to finish its initial rendering.
        await new Promise(resolve => setTimeout(resolve, 2000));

        return this.page.title();
    }

    async close() {
        if (this.browser) {
            await this.browser.close();
            this.browser = null;
            this.page = null;
        }
    }

    async _captureHtml(){
        const html = await this.page.evaluate(() => {
            const elements = document.elementsFromPoint(
                window.innerWidth / 2,
                window.innerHeight / 2
            );

            return document.documentElement.outerHTML;
        });

        return html;
    }

    async _elementToXpath(elements) {
        let prompt = `
# HTML ELEMENT IDENTIFICATION AND XPATH MAPPING

You are an HTML element identification agent.

## 1. INPUT

You will receive:

1. A collection of element identification descriptions generated from an application workflow.
2. The actual HTML source of the application.

Each element contains:
- id: Unique element identifier.
- identification_mechanism: A descriptive explanation of how to identify and locate the intended element.

## 2. OBJECTIVE

For every supplied element, analyze the actual HTML and identify the exact corresponding DOM element.

Generate a valid XPath expression that uniquely identifies the intended element in the supplied HTML.

Map each element ID to its corresponding XPath.

## 3. ELEMENT IDENTIFICATION

For each element:

1. Understand its identification mechanism and intended purpose.
2. Search the supplied HTML for the corresponding element.
3. Analyze its tag, attributes, text, accessible name, relationships and surrounding DOM context.
4. Consider parent-child relationships and repeated elements.
5. Use the identification description to distinguish the intended element from similar elements.
6. Construct an XPath that identifies the exact target element.
7. Ensure the XPath is grounded entirely in the supplied HTML.

### Identification considerations

Use any available HTML evidence, including:

- Element tag names.
- IDs and classes.
- Names and values.
- Attributes and attribute values.
- Visible text.
- ARIA labels and roles.
- Placeholder text.
- Data attributes.
- Parent and ancestor elements.
- Child elements.
- Sibling relationships.
- Form and section context.
- Table rows and their associated data.
- Other relevant DOM relationships.

Do not assume that a particular attribute or identification technique must be used.

Choose the most reliable XPath based on the actual HTML structure.

## 4. XPATH GENERATION RULES

1. Generate XPath expressions that resolve to the intended element.
2. Prefer specific and stable identifying attributes when available.
3. Use meaningful DOM relationships when attributes alone are insufficient.
4. For repeated elements, use surrounding context to identify the correct instance.
5. Avoid absolute XPath expressions based on the complete document hierarchy when a more stable relative XPath is possible.
6. Do not invent HTML attributes, element IDs, text or DOM relationships.
7. Do not use CSS selectors or other locator formats. The output must contain XPath expressions.
8. Do not generate an XPath based on assumptions about HTML that was not supplied.
9. An XPath must identify the actual target, not merely a nearby container or parent.
10. Prefer an XPath that uniquely identifies the element within the supplied HTML.

## 5. UNRESOLVED ELEMENTS

If an element cannot be reliably identified:

- Do not guess.
- Do not generate a fabricated XPath.
- Do not map it to a similar but incorrect element.
- Exclude it from the mappings array.

Only return mappings for elements that can be confidently resolved using the supplied HTML.

## 6. OUTPUT FORMAT

Return strictly valid JSON using exactly this structure:

{
  "mappings": [
    {
      "element_id": "E1",
      "xpath": "//button[@id='submit']"
    },
    {
      "element_id": "E2",
      "xpath": "//input[@name='email']"
    }
  ]
}

Rules:

- The root must contain only mappings.
- Each mapping must contain exactly element_id and xpath.
- element_id must match the supplied element ID exactly.
- xpath must contain the actual XPath expression.
- Do not include duplicate mappings for the same element ID.
- Do not include elements that cannot be resolved.

## 7. VALIDATION

Before returning the result, verify:

1. Every mapping corresponds to a supplied element.
2. Every XPath is derived from the supplied HTML.
3. Every XPath resolves to the intended element.
4. The XPath distinguishes the intended element from similar elements.
5. No fabricated attributes or DOM structures are used.
6. No element ID has multiple mappings.
7. The output is valid JSON.

## 8. FINAL INSTRUCTIONS

Analyze all supplied element identification mechanisms against the actual HTML.

Generate the most reliable XPath for every confidently identified element.

Exclude unresolved elements rather than guessing.

Return ONLY the JSON object. Do not include explanations, Markdown, comments or additional properties.

---

ELEMENTS:

***ELEMENTS***

HTML:

***HTML***
        `;

        const html = await this._captureHtml();
        prompt = prompt.replaceAll("***ELEMENTS***", JSON.stringify(elements));
        prompt = prompt.replaceAll("***HTML***", html);

        const response = await this.llm.generate({ prompt: prompt, json: true });
        Logger.detailed("Elements identification: " + JSON.stringify(response));
        
        return response.mappings;
    }
}

module.exports = Exec;