const GraphService = require('./services/graphService');
const WorkflowService = require('./services/workflowService');
const RunnerIdentificationService = require('./services/runnerIdentificationService');
const StaticAnalyzer = require('./analysis/static/staticAnalyzer');
const OrchestratorAgent = require('./analysis/deep/orchestratorAgent');

const Logger = require('./utils/logger');
const globals = require("./globals");
const SessionManager = require("./session/sessionManager");

class Engine {
    constructor() {
        this.graphService = new GraphService();
        this.workflowService = new WorkflowService(); 
        this.runnerIdentificationService = new RunnerIdentificationService();
        this.staticAnalyzer = new StaticAnalyzer();

        this.orchestratorAgent = new OrchestratorAgent();
    }

    async run() {        
        try {
            Logger.essential("[ENGINE] Starting Deeplyzer...");
            SessionManager.updateState("in_progress");

            // step 1: build graph
            if (globals.config.build_graph ?? true) {
                globals.graphs = await this.graphService.buildGraphs();
            }

            if(!globals.graphs || globals.graphs.length == 0) {
                globals.graphs = await this.graphService.loadGraphs();           
            }

            // step 2: build workflows
            if(SessionManager.checkStage("build_workflows")) {
                globals.workflows = this.workflowService.build();

                SessionManager.updateStage("build_workflows");
            }

            if(!globals.workflows) {
                globals.workflows = this.workflowService.loadWorkflows();
            }

            this.workflowService.fillSources();

            // step 3: identify runners
            if(SessionManager.checkStage("identify_runners")) {
                globals.runners = await this.runnerIdentificationService.identify();

                SessionManager.updateStage("identify_runners");
            }

            if(!globals.runners) {
                globals.runners = this.runnerIdentificationService.loadRunners();
            }

            // step 4: perform static code analysis
            /*if (SessionManager.checkStage("static_analysis")) {
                if (globals.config.static_analysis ?? true) {
                    await this.staticAnalyzer.analyze(graphs, workflows);

                    SessionManager.updateStage("static_analysis");
                }
            }*/

            // step 4: perform deep code analysis
            if (SessionManager.checkStage("deep_analysis")) {
                if (globals.config.deep_analysis ?? true) {
                    Logger.essential("[ENGINE] Starting deep analysis...");
                    await this.orchestratorAgent.start(globals.workflows);
                    
                    SessionManager.updateStage("deep_analysis");
                }
            }

            SessionManager.updateState("completed");
            Logger.essential("[ENGINE] Execution completed.");
        } catch (error) {
            Logger.error("[ENGINE ERROR]", error);
            throw error;
        }
    }
}

module.exports = Engine;
