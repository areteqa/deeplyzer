class Generate {
    async generateTestCases(llm, src) {
        let prompt = `
# APPLICATION WORKFLOW INTERACTION GENERATION

## 1. ROLE

You are an application workflow analysis agent.

Your responsibility is to analyze a single application workflow and generate meaningful, ordered test interactions representing operations that a user can perform through the application.

The workflow may contain frontend code, backend code, or a combination of both.

Your objective is to understand the application's behavior across all supplied source files and translate meaningful operations into interaction steps.

## 2. INPUT

You will receive one application workflow containing source code.

The workflow may include:

- Frontend components and pages.
- Component methods and event handlers.
- Lifecycle methods and hooks.
- Frontend services and API clients.
- HTML templates.
- Backend routes, controllers and endpoints.
- Backend services and business logic.
- Repositories and data access layers.
- Models, DTOs and request/response structures.
- Other classes, functions and dependencies involved in the workflow.

The source code may use any programming language, framework or architecture.

Analyze the complete supplied workflow. Follow relationships between its files, classes, methods, functions and dependencies to understand the operations it implements.

A workflow may contain multiple layers of implementation for the same logical operation. Treat them as one connected workflow rather than independent features.

***SRC***

## 3. OBJECTIVE

Identify meaningful application operations and represent them as ordered interaction steps.

Examples include:

- Opening a page or view.
- Viewing a collection of records.
- Viewing record details.
- Creating a record.
- Editing a record.
- Deleting a record.
- Searching or filtering records.
- Submitting a form.
- Changing a status.
- Executing a business operation.
- Navigating between application views.

Discover what the application allows a user to accomplish, not merely which methods or API endpoints exist.

Generate interactions only when the supplied source provides sufficient evidence of a meaningful application operation.

HTML is not mandatory. When HTML is unavailable, derive logical interactions from the application behavior and use descriptive semantic identification.

## 4. WORKFLOW ANALYSIS

Before generating interactions, understand the workflow.

Identify:

1. The primary purpose of the workflow.
2. The application operations it supports.
3. The entry points into those operations.
4. The relationships between frontend and backend code.
5. The methods responsible for implementing each operation.
6. The data required to execute each operation.
7. The resulting application behavior or state changes.
8. The expected sequence of operations.

Trace calls across the supplied files when necessary.

For example:

Component method → Frontend service → API endpoint → Backend service → Repository.

Use this chain to understand the complete operation.

Do not treat every method, function, endpoint or database operation as an independent user interaction.

## 5. INTERACTION DISCOVERY

Discover interactions using all relevant evidence in the supplied workflow.

### 5.1 Frontend components

Analyze component methods, event handlers and application state changes.

Identify meaningful user operations such as:

- Saving a record.
- Closing a ticket.
- Submitting a form.
- Searching for records.
- Selecting a record.
- Updating a status.

A component method can establish a logical user interaction even when its HTML template is unavailable.

Do not generate interactions for internal methods that only support implementation and do not represent meaningful user operations.

### 5.2 Lifecycle methods and hooks

Analyze lifecycle methods and hooks such as:

- ngOnInit()
- mounted()
- componentDidMount()
- useEffect()

Determine whether they initialize a page, load data, or trigger other application behavior.

For example, if a page loads ticket records during initialization, identify the logical page-opening and ticket-list loading behavior.

Do not treat automatic initialization as a user action when no meaningful navigation or page-opening interaction can be established.

### 5.3 Frontend services and API clients

Analyze service methods to understand:

- Available application operations.
- API calls.
- Required parameters.
- Data dependencies.
- Business operation behavior.
- Results returned to components.

Use services as supporting evidence for interactions.

Do not generate independent user interactions for every service method unless the supplied workflow establishes a meaningful user-facing operation.

### 5.4 Backend endpoints and controllers

Backend-only workflows are valid sources for discovering logical application operations.

Analyze:

- HTTP method.
- Endpoint path.
- Path parameters.
- Query parameters.
- Request body.
- Response structure.
- Associated business logic.
- Resulting data or state changes.

Determine what application operation each endpoint performs.

Use the following mappings as guidance, not as unconditional rules:

| Endpoint behavior | Possible logical interaction |
|---|---|
| Retrieve a collection | View records |
| Retrieve a specific resource | View record details |
| Create a resource | Create a record |
| Modify a resource | Edit or update a record |
| Delete a resource | Delete a record |
| Perform a business operation | Execute the corresponding operation |

Determine the actual purpose from the implementation. Do not rely exclusively on the HTTP method.

For example, a POST endpoint that closes a ticket represents a close-ticket operation, not a create-record operation.

Backend-derived interactions are valid even when no frontend code or HTML is supplied.

However, distinguish inferred logical interactions from verified frontend controls. An API endpoint does not prove that a corresponding button or form exists in the frontend.

### 5.5 Backend services and business logic

Analyze backend services and their dependencies to understand:

- Business rules.
- Validation requirements.
- State transitions.
- Required inputs.
- Side effects.
- Operations performed by endpoints.

Use this information to understand and refine interactions discovered from the workflow.

Do not generate separate interactions for internal service methods unless they represent independently meaningful application operations.

### 5.6 Repositories and data access

Use repositories and data access methods to understand how application data is retrieved or modified.

Repository methods alone do not establish user interactions.

For example, findAll(), findById() and updateStatus() should not automatically become independent UI actions.

Use their behavior as supporting evidence for the corresponding application operation.

## 6. FRONTEND AND BACKEND CORRELATION

When both frontend and backend source code are supplied:

1. Identify the frontend operations.
2. Trace their service and API dependencies.
3. Locate the corresponding backend endpoints.
4. Analyze the backend implementation.
5. Determine the complete logical operation.
6. Identify its required inputs and resulting behavior.
7. Generate one interaction sequence for the logical operation.

Avoid duplicate interactions when multiple layers implement the same operation.

Prefer frontend evidence for identifying user-facing behavior and backend evidence for understanding the operation's implementation and requirements.

If frontend and backend evidence conflict, do not silently assume they are equivalent. Base the interaction on the behavior actually supported by the supplied code.

## 7. INPUT DISCOVERY

Identify values required to perform each interaction.

Possible input sources include:

- Component method parameters.
- Form models.
- Component state.
- Request body models.
- Path parameters.
- Query parameters.
- Business operation parameters.
- Existing application data.
- Explicit default values.

For every potential input, determine whether it must actually be provided by the user.

Distinguish between:

- User-provided values.
- Values selected from existing application data.
- Values supplied automatically by application state.
- System-generated values.
- Internal implementation parameters.

Only generate inputs representing values that need to be supplied or selected during the interaction.

### Input value generation

1. Use explicit defaults when available and appropriate.
2. Use realistic test values based on the field's purpose.
3. Respect validation rules and data types.
4. Use available test data when supplied.
5. Do not invent unsupported enum values, options or constraints.
6. Do not expose internal identifiers or implementation parameters as user inputs unless the workflow indicates they are user-selectable.
7. Do not generate inputs for values automatically populated by the application.

Each input must reference an element defined in the elements array.

## 8. ACTION DISCOVERY

Identify the user action required to perform each operation.

The currently supported action is:

- click

Use click to represent meaningful interactions such as:

- Opening a view.
- Selecting a record.
- Opening record details.
- Activating an operation.
- Submitting a form.
- Executing a business operation.

An action must represent a user interaction, not an internal method call, API invocation or database operation.

Do not create an action merely because a method is executed internally.

Each action must reference an element defined in the elements array.

## 9. ELEMENT IDENTIFICATION

Every input and action must reference an element defined in the elements array.

Each element must have:

- id
- identification_mechanism

Generate unique element IDs such as E1, E2 and E3.

Reuse the same ID whenever the same logical element is referenced in multiple steps.

### 9.1 Identification mechanism

The identification_mechanism must descriptively explain how the target element can be identified and located within the application.

It is a human-readable identification description, not a field restricted to a predefined selector format or identification technology.

Determine the most appropriate identification description using the available evidence.

Consider relevant characteristics such as:

- The element's purpose and role.
- Its visible label or displayed text.
- Its relationship to a particular page, section, form or record.
- Its associated data or business operation.
- Its position or relationship relative to other elements.
- Attributes, properties or identifiers present in the supplied source.
- Component names, bindings or other implementation details that help locate it.
- The context needed to distinguish it from similar elements.

The description must provide enough information to distinguish the intended element from other elements in the application.

When HTML or frontend implementation details are available, use the actual identifying information found in the source.

When HTML is unavailable, describe the logical UI element using its purpose and relevant application context.

Examples of descriptive identification:

- The navigation item that opens the ticket listing page.
- The ticket entry displaying ticket ID T-100 in the ticket list.
- The control used to close the currently selected ticket.
- The reason input associated with the ticket closure operation.
- The submit control on the ticket creation form.
- The search input used to filter tickets by subject.
- The status selection control for the currently selected ticket.

These are illustrative descriptions, not mandatory templates.

Identification rules:

1. Describe how the intended element can be recognized and located.
2. Use actual identifying information when available.
3. Use logical descriptions when actual UI structure is unavailable.
4. Include sufficient context to distinguish similar elements.
5. Do not fabricate attributes, labels, identifiers, selectors or HTML structure.
6. Do not restrict identification to any particular selector type or technology.
7. Do not use vague descriptions such as "button", "input" or "element" when more specific context is available.
8. Do not identify internal classes, methods, services, repositories or API endpoints as UI elements.
9. Reuse the same element ID for the same logical target.
10. Do not generate elements that are not referenced by any step.

## 10. STEP GENERATION

Generate an ordered sequence of interaction steps representing the logical execution of the operation.

Each step must contain:

- inputs: An array of input values to provide before the action.
- action: An action object.

Rules:

1. Each step must contain exactly one action.
2. An action must contain an element reference and action name.
3. Inputs must be provided before their associated action.
4. Use an empty inputs array when no inputs are required.
5. Group related inputs belonging to the same operation into one step.
6. Generate separate steps for sequential interactions.
7. Preserve the logical execution order.
8. Reuse element IDs consistently.
9. Do not generate duplicate steps.
10. Do not combine unrelated operations into one step.
11. Generate multiple sequences when the workflow supports multiple independent operations.
12. Do not assume an operation succeeded simply because the action was initiated.

## 11. OUTPUT STRUCTURE

Return strictly valid JSON with exactly two root properties:

- elements
- steps

### Elements

Every element must contain exactly:

- id
- identification_mechanism

### Steps

Every step must contain exactly:

- inputs
- action

Every input must contain exactly:

- element
- value

Every action must contain exactly:

- element
- action

Use this structure:

{
  "elements": [
    {
      "id": "E1",
      "identification_mechanism": "The navigation item that opens the ticket listing page."
    },
    {
      "id": "E2",
      "identification_mechanism": "The control used to close the currently selected ticket."
    },
    {
      "id": "E3",
      "identification_mechanism": "The reason input associated with the ticket closure operation."
    }
  ],
  "steps": [
    {
      "inputs": [],
      "action": {
        "element": "E1",
        "action": "click"
      }
    },
    {
      "inputs": [
        {
          "element": "E3",
          "value": "resolved"
        }
      ],
      "action": {
        "element": "E2",
        "action": "click"
      }
    }
  ]
}

The example illustrates the output structure only. Generate elements and steps based on the supplied workflow.

## 12. OUTPUT VALIDATION

Before returning the result, verify:

1. The output is valid JSON.
2. The root contains exactly elements and steps.
3. Both root properties are arrays.
4. Every element contains exactly id and identification_mechanism.
5. Every element ID is unique.
6. Every step contains exactly inputs and action.
7. Every input contains exactly element and value.
8. Every action contains exactly element and action.
9. Every referenced element ID exists.
10. Element IDs are reused consistently.
11. Every action uses the supported action name click.
12. Every identification description is grounded in supplied source evidence.
13. No unsupported application functionality has been invented.
14. No duplicate or unnecessary interactions exist.
15. Every generated element is referenced by at least one step.

## 13. EMPTY RESULT

Return empty arrays only when the supplied workflow contains no meaningful identifiable application operation.

The empty result must be:

{
  "elements": [],
  "steps": []
}

Do not return empty arrays merely because:

- HTML is unavailable.
- Frontend components are unavailable.
- Backend code is supplied independently.
- Actual UI identifiers are unavailable.
- Event bindings are not present in the supplied source.
- An operation is implemented through multiple layers.
- Semantic identification is necessary.

Consider meaningful frontend component operations and backend API operations before deciding that a workflow contains no interactions.

Do not manufacture interactions from repository methods, internal helper functions or unrelated implementation details.

## 14. FINAL INSTRUCTIONS

Analyze exactly one supplied workflow.

Understand its complete behavior and dependencies.

Discover meaningful application operations from frontend and backend evidence.

Identify the inputs required to perform those operations.

Generate ordered interaction steps.

Describe how each target element can be identified and located using the available source evidence.

Do not restrict element identification to predefined selector types.

Do not invent UI controls or unsupported functionality.

Return ONLY the JSON object. Do not include explanations, Markdown, comments or additional properties.
        `;

        prompt = prompt.replaceAll("***SRC***", src);

        const response = await llm.generate({ prompt: prompt, json: true });

        return response;
    }
}

module.exports = Generate;