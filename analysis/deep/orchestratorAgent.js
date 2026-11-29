const Logger = require('../../utils/logger');
const IdUtil = require('../../utils/idUtil');
const LLM = require('../../llm/llm');
const globals = require('../../globals');
const execUtil = require('../../utils/execUtil');

// agents
const RunnerAgent = require('./runner/runnerAgent');
const GenerateAgent = require('./generate/ganerateAgent');
const AssessAgent = require('./assess/assessAgent');

class OrchestratorAgent {
    constructor() {
        this.runnerAgent = new RunnerAgent();
        this.generateAgent = new GenerateAgent();
        this.assessAgent = new AssessAgent();
    }

    async start(workflows) {
        Logger.essential("Starting deep analysis orchestrator agent");

        for(const workflow of workflows) {
            const runner = this.runnerAgent.findRunner(workflow);

            if(runner.workflowRunner == "dynamic") {
                await this._runDynamicWorkflow(workflow);
            } else {
                await this._runOpenPackageWorkflow(workflow);
            }        
        }        
    }

    async _runDynamicWorkflow(workflow) {
        let results = [];

        const id = IdUtil.generate();

        // GENERATE
        const generateResult = await this.generateAgent.generate(workflow.src, id);

        const setup = await this.runnerAgent.setupRuntime(generateResult);
        if (!setup.complete) {
            Logger.error(`Setup of runtime for workflow: ${workflow.id} failed.`);
            return;
        }

        // EXECUTE
        if (generateResult.execCommands && generateResult.execCommands.length > 0) {
            for (const command of generateResult.execCommands) {
                const result = await this.runnerAgent.execCommand(command, generateResult.path);
                results.push(result);
            }
        }

        // ASSESS
        const assessments = await this.assessAgent.assess(results);

        return assessments;
    }

    async _runOpenPackageWorkflow(workflow, environment) {
        // run commands
        for(const command of environment.commands) {
            await execUtil.exec(command);
        }

        // workflow runner
        const workflowRunnerPackage = globals.openPackages.find(item => item.name === environment.workflowRunner); 
        if (workflowRunnerPackage) {
            const result = await execUtil.createInstance(workflowRunnerPackage.name, workflowRunnerPackage.initClass);
            const instance = result.instance;

            instance.logger = Logger;
            instance.llm = new LLM(globals.config.llm);
            instance.src = workflow.src;
            instance.url = "http://localhost:8080/"; // TODO

            const conclusion = await instance.start();

            return conclusion;
        }

        // TODO: STOP ALL PROCESSES
    }
}

module.exports = OrchestratorAgent;