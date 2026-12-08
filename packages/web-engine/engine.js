const Generate = require('./generate/generate');
const Exec = require('./exec/exec');
const Assess = require('./assess/assess');

class DeeplyzerWebEngine {
    constructor() {
        console.log("Deeplyzer Web Engine initialized");

        this.generate = new Generate();
        this.exec = new Exec();
        this.assess = new Assess();
    }

    async start() {
        const results = [];

        // find init url based on std outs
        this.url = await _this._findInitUrl();

        if(this.url == "NONE") return;

        // generate
        const testCase = await this.generate.generateTestCases(this.llm, this.src);
        this.logger.detailed("deeplyzer-web-engine: " + JSON.stringify(testCase));

        // execute
        await this.exec.init(this.llm);
        await this.exec.navigate(this.url);
        const result = await this.exec.execTestCase(testCase);
        this.logger.detailed("deeplyzer-web-engine: " + JSON.stringify(result));

        results.push({
            testCase: testCase,
            result: result, 
        });
        await this.exec.close();

        // assess
        const conclusion = await this.assess.assessResults(this.llm, results);
        this.logger.detailed("deeplyzer-web-engine: " + JSON.stringify(conclusion));

        return conclusion;
    }

    async _findInitUrl() {
        let prompt = `
You are a URL extraction engine.

Analyze the provided standard output logs and identify the URL at which the application or server is running.

### Instructions
1. Identify the primary application/server URL from the provided standard output.
2. Support any programming language, framework, runtime, or server technology.
3. Recognize common startup messages, listening addresses, server-ready messages, and port information.
4. Prefer locally accessible application URLs (localhost or 127.0.0.1) over network URLs when multiple URLs are present.
5. If multiple URLs are present, select the one that represents the primary application endpoint.
6. Ignore unrelated URLs such as documentation links, package registries, CDNs, external API endpoints, and dependency URLs.
7. Do not construct, guess, or infer URLs from incomplete information.
8. If no reliably identifiable application/server URL is available, return NULL.

### Input

***STDOUTS***

### Output requirements
- Return only the identified URL.
- If no URL is identifiable, return exactly NULL.
- No explanations, markdown, quotes, or additional text.
        `;

        prompt = prompt.replaceAll("***STDOUTS***", JSON.stringify(this.stdouts));
        this.logger.detailed("deeplyzer-web-engine: identify url: " + prompt);

        const response = await llm.generate({ prompt: prompt, text: true });
        this.logger.detailed("deeplyzer-web-engine: url identified: " + response);

        return response;
    }
 }

module.exports = DeeplyzerWebEngine;