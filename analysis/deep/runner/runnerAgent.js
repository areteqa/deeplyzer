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

    async identifyRuntime(runner) {
        let prompt = PromptsUtil.read("deep.runner.identify.runtime");
        prompt = prompt.replaceAll("***FILES***", JSON.stringify(runner.files));
        Logger.detailed("Identify runtime details: " + prompt);

        const response = await this.llm.generate({ prompt: prompt, json: true });
        Logger.detailed("Commands Generated: " + JSON.stringify(response));

        return response.commands;
    }

    async setupRuntime(runtimeCommands) {
        // install runtime
        let results = [], complete = false;

        for (let attempts = 0; attempts < 3; attempts++) {
            results = await this._setupRuntime(runtimeCommands, results);
            const assessment = await this._assessSetupRuntimeResults(runtimeCommands, results);

            if (assessment) { complete = true; break; }
        }

        return { complete: complete }
    }

    async execCommand(command, id) {
        let result = null, results = [], complete = false;
        let cmd = command;

        Logger.detailed("Initiating command execution: " + command);

        for (let attempts = 0; attempts < 5; attempts++) {
            if (results.length > 0) {
                let prompt = PromptsUtil.read("deep.runner.command");

                const executionHistory = results.map((item, index) => {
                    return `COMMAND ${index + 1}: ${item.command}
                            RESULT ${index + 1}:
                            ${JSON.stringify(item.result)}`;
                            }).join("\n\n");

                prompt = prompt.replaceAll("***COMMAND***", JSON.stringify(cmd));
                prompt = prompt.replaceAll("***OS***", process.platform);
                prompt = prompt.replaceAll("***RESULT***", executionHistory);
                Logger.detailed("Exec command details: " + prompt);

                const response = await this.llm.generate({ prompt: prompt, json: true });
                Logger.detailed("Command Generated: " + JSON.stringify(response));

                cmd = response.command;
            }

            result = await execUtil.exec(cmd, id);
            results.push({
                command: cmd,
                result: result
            });

            const assessment = await this._assessExecCommandResults(cmd, result);

            if (assessment) { complete = true; break; }
        }

        return { complete: complete }
    }

    async setupOpenPackage(packageName, installations) {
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

    async _assessSetupRuntimeResults(runtimeDetails, results) {
        let prompt = PromptsUtil.read("deep.runner.assess.runtime");
        prompt = prompt.replaceAll("***RUNTIME_DETAILS***", runtimeDetails);
        prompt = prompt.replaceAll("***RESULTS***", JSON.stringify(results ?? "NONE"));
        Logger.detailed("Assess runtime setup details: " + prompt);

        const response = await this.llm.generate({ prompt: prompt, text: true });
        Logger.detailed("Setup Exit: " + response);

        return String(response || "").trim().toUpperCase() === "TRUE";
    }

    async _assessExecCommandResults(command, results) {
        let prompt = PromptsUtil.read("deep.runner.assess.command");
        prompt = prompt.replaceAll("***COMMAND***", command);
        prompt = prompt.replaceAll("***RESULTS***", JSON.stringify(results ?? "NONE"));
        Logger.detailed("Assess run command details: " + prompt);

        const response = await this.llm.generate({ prompt: prompt, text: true });
        Logger.detailed("Exec Exit: " + response);

        return String(response || "").trim().toUpperCase() === "TRUE";
    }
}

module.exports = RunnerAgent;