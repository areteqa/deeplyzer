const LLM = require('../../../llm/llm');
const globals = require('../../../globals');
const Logger = require('../../../utils/logger');
const FileUtil = require('../../../utils/fileUtil');
const PromptsUtil = require('../../../utils/promptsUtil');

class GenerateAgent {
    constructor() {
        this.llm = new LLM(globals.config.llm);
        this.fileUtil = new FileUtil();
    }

    async generate(src, id) {
        const srcPath = this.fileUtil.getSourcePath(id);

        let prompt = PromptsUtil.read("deep.generate");
        prompt = prompt.replaceAll("***SOURCE***", src);
        prompt = prompt.replaceAll("***OS***", process.platform);
        prompt = prompt.replaceAll("***PATH***", srcPath);

        Logger.detailed("Generate Agent Internal Prompt: " + prompt);

        let response = await this.llm.generate({ prompt: prompt, json: true });
        Logger.detailed("Generate Agent Internal Response: " + JSON.stringify(response));
        
        this.fileUtil.saveCodeFiles(response.files, id);

        return {
              runtimeCommands: response.runtimeCommands,
              execCommands: response.execCommands,
              path: srcPath
        };
    }
}

module.exports = GenerateAgent;