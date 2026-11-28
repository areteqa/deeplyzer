const LLM = require('../llm/llm');
const PromptsUtil = require('../utils/promptsUtil');
const Logger = require('../utils/logger');
const globals = require("../globals");
const fs = require('fs');
const path = require('path');

class RunnerIdentificationService {
    static baseDir = path.join(process.cwd(), ".deeplyzer");
    static runnersFile = path.join(RunnerIdentificationService.baseDir, "runners.json");

    constructor() {
        this.llm = new LLM(globals.config.llm);
    }

    async identify() {
        const files = globals.graphs.map(graph => graph.file).filter(Boolean);
        let openPackageDefinitions = this._readOpenPackageDefinitions();
        openPackageDefinitions = JSON.parse(openPackageDefinitions);
        globals.openPackages = openPackageDefinitions;
        
        const definitions = openPackageDefinitions.map(item => ({ name: item.name, description: item.description }));

        let prompt = PromptsUtil.read("graph.identify.runner");
        prompt = prompt.replaceAll("***FILES***", JSON.stringify(files));
        prompt = prompt.replaceAll("***WORKFLOW_RUNNERS***", JSON.stringify(definitions));
        Logger.detailed("Identify Runners Prompt: " + prompt);

        const response = await this.llm.generate({ prompt: prompt, json: true });
        Logger.detailed("Identify Runners: " + JSON.stringify(response));

        this._saveRunners(response.runners);

        return response.runners;
    }

    _readOpenPackageDefinitions() {
        const filePath = path.join(__dirname, '..', 'open-packages.json');
        const content = fs.readFileSync(filePath, 'utf8');

        return content;
    }

    loadRunners() {
        if (!fs.existsSync(RunnerIdentificationService.runnersFile)) {
            return [];
        }

        try {
            return JSON.parse(
                fs.readFileSync(RunnerIdentificationService.runnersFile, "utf8")
            );
        } catch (error) {
            throw new Error(`Failed to load runners: ${error.message}`);
        }
    }

    _saveRunners(runners) {
        fs.mkdirSync(RunnerIdentificationService.baseDir, { recursive: true });

        fs.writeFileSync(
            RunnerIdentificationService.runnersFile,
            JSON.stringify(runners, null, 4),
            "utf8"
        );
    }

}

module.exports = RunnerIdentificationService;