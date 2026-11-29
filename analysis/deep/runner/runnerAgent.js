const LLM = require('../../../llm/llm');
const PromptsUtil = require('../../../utils/promptsUtil');
const Logger = require('../../../utils/logger');
const globals = require('../../../globals');
const execUtil = require('../../../utils/execUtil');

class RunnerAgent {
    constructor() {
        this.llm = new LLM(globals.config.llm);
    }

    findRunner(workflow) {
        // 1. Collect node IDs
        const nodeIds = new Set([
            workflow.node,
            ...(workflow.childNodes || [])
        ]);

        // 2. Map node IDs to source files
        const sourceFiles = new Set();

        for (const graph of globals.graphs || []) {
            const nodes = graph.graph?.nodes || [];

            if (nodes.some(node => nodeIds.has(node.id))) {
                if (graph.file?.file) {
                    sourceFiles.add(graph.file.file);
                }
            }
        }

        // 3. Find matching runners
        return (globals.runners || []).find(runner =>
            (runner.files || []).some(file => sourceFiles.has(file))
        );
    }

    async setup(generateResult) {
        // install runtime
        let results = [];
        let complete = false;
        for (let attempts = 0; attempts < 3; attempts++) {
            results = await this._setupRuntime(generateResult.runtimeCommands, results);
            const assessment = await this._assessResults(generateResult.runtimeCommands, results);

            if (assessment) { complete = true; break; }
        }

        /*// install open package if required for the runner
        const workflowRunnerPackage = globals.openPackages.find(item => item.name === runner.workflowRunner);
        if (workflowRunnerPackage) {
            results = await this._setupOpenPackage(workflowRunnerPackage.name, workflowRunnerPackage.installations);
        }*/

        return { complete: complete }
    }

    async _setupOpenPackage(packageName, installations) {
        const results = [];

        const installResult = await execUtil.installPackage(packageName);
        results.push(installResult);

        if (installResult.success) {
            const loadResult = await execUtil.loadPackage(packageName);
            results.push(loadResult);
        }

        if(installations && installations.length > 0) {
            for(const installation of installations) {
                await execUtil.exec(installation);
            }
        }

        return results;
    }

    async _setupRuntime(runtimeCommands, existingResults) {
        let commands = runtimeCommands;

        if (existingResults.length > 0) {
            let prompt = PromptsUtil.read("deep.runner.runtime");
            prompt = prompt.replaceAll("***RUNTIME_DETAILS***", JSON.stringify(runtimeCommands));
            prompt = prompt.replaceAll("***OS***", process.platform);
            prompt = prompt.replaceAll("***RESULTS***", JSON.stringify(existingResults ?? "NONE"));
            Logger.detailed("Setup runtime details: " + prompt);

            const response = await this.llm.generate({ prompt: prompt, json: true });
            Logger.detailed("Commands Generated: " + JSON.stringify(response));

            commands = response.commands;
        }

        const results = [];
        for(const command of commands) {
            const result = await execUtil.exec(command);

            results.push(result);
        }

        return results;
    }

    async _assessResults(runtimeDetails, results) {
        let prompt = PromptsUtil.read("deep.runner.assess");
        prompt = prompt.replaceAll("***RUNTIME_DETAILS***", runtimeDetails);
        prompt = prompt.replaceAll("***RESULTS***", JSON.stringify(results ?? "NONE"));
        Logger.detailed("Setup runtime details: " + prompt);

        const response = await this.llm.generate({ prompt: prompt, text: true });
        Logger.detailed("Setup Exit: " + response);

        return String(response || "").trim().toUpperCase() === "TRUE";
    }
}

module.exports = RunnerAgent;