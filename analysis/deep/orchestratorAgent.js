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

    async start(workflows, staticAnalysisResults) {
        Logger.essential("Starting deep analysis orchestrator agent");

        for(const workflow of workflows) {
            const runner = this.runnerAgent.findRunner(workflow);

            if(runner.workflowRunner == "dynamic") {
                await this._runDynamicWorkflow(workflow);
            } else {
                await this._runOpenPackageWorkflow(workflow, runner);
            }        
        }        
    }

    async _runDynamicWorkflow(workflow) {
        let results = [];

        const id = IdUtil.generate();

        // GENERATE
        const generateResult = await this.generateAgent.generate(workflow.src, id);

        const setup = await this.runnerAgent.setupRuntime(generateResult.runtimeCommands);
        if (!setup.complete) {
            Logger.error(`Setup of runtime for workflow: ${workflow.id} failed.`);
            return;
        }

        // EXECUTE
        if (generateResult.execCommands && generateResult.execCommands.length > 0) {
            for (const command of generateResult.execCommands) {
                const result = await this.runnerAgent.execCommand(command, id);
                results.push(result);
            }
        }

        // ASSESS
        const assessments = await this.assessAgent.assess(results);

        return assessments;
    }

    async _runOpenPackageWorkflow(workflow, runner) {
        const pids = [], stdouts = [];
        // Step 1: setup runtime, run servers
        const commands = await this.runnerAgent.identifyRuntime(runner);
        const setup = await this.runnerAgent.setupRuntime(commands.runtimeCommands);
        if (!setup.complete) {
            Logger.error(`Setup of runtime for workflow: ${workflow.id} failed.`);
            return;
        }

        if (commands.execCommands.length > 0) {
            for (const command of commands.execCommands) {
                const result = await this.runnerAgent.execCommand(command, "", commands.execCommands);
                if(!result.complete) return;

                pids.push(...result.pids);        
                stdouts.push(...result.stdouts);        
            }
        }

        // Step 2: open package installation, execution
        const workflowRunnerPackage = globals.openPackages.find(item => item.name === runner.workflowRunner); 
        if (workflowRunnerPackage) {
            await this.setupOpenPackage(workflowRunnerPackage.name, workflowRunnerPackage.installations);

            const result = await execUtil.createInstance(workflowRunnerPackage.name, workflowRunnerPackage.initClass);
            const instance = result.instance;

            instance.logger = Logger;
            instance.llm = new LLM(globals.config.llm);
            instance.src = workflow.src;
            instance.stdouts = stdouts;

            const conclusion = await instance.start();

            return conclusion;
        }

        await execUtil.killProcesses(pids);
    }
}

module.exports = OrchestratorAgent;