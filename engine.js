const GraphService = require('./services/graphService');
const WorkflowService = require('./services/workflowService');
const RunnerIdentificationService = require('./services/runnerIdentificationService');
const StaticAnalyzer = require('./analysis/static/staticAnalyzer');
const OrchestratorAgent = require('./analysis/deep/orchestratorAgent');

const FileUtil = require('./utils/fileUtil');
const Logger = require('./utils/logger');
const globals = require("./globals");

class Engine {
    constructor() {
        this.results = [];
        this.fileUtil = new FileUtil();

        this.graphService = new GraphService();
        this.workflowService = new WorkflowService(); 
        this.runnerIdentificationService = new RunnerIdentificationService();
        this.staticAnalyzer = new StaticAnalyzer();

        this.orchestratorAgent = new OrchestratorAgent();
    }

    async run() {        
        try {
            Logger.essential("[ENGINE] Starting Deeplyzer...");

            this.results = [];

            // step 1: build graph
            await this.graphService.buildGraphs();

            // step 2: build / load workflows
            if(this.graphService.hasUpdates()) {
                globals.workflows = this.workflowService.build();
            } else {
                globals.workflows = this.workflowService.loadWorkflows();
            }

            this.workflowService.fillSources();

            // step 3: identify runners
            if(this.graphService.hasUpdates()) {
                globals.runners = await this.runnerIdentificationService.identify();
            } else {
                globals.runners = this.runnerIdentificationService.loadRunners();
            }

            const staticAnalysisEnabled = globals.config.static_analysis ?? true;
            const deepAnalysisEnabled = globals.config.deep_analysis ?? true;
            
            // step 4: perform static code analysis
            if (staticAnalysisEnabled || deepAnalysisEnabled) {
                this.staticAnalysisResults = await this.staticAnalyzer.analyze(globals.graphs, globals.workflows);

                if(this.staticAnalysisResults) {
                    this.results.push(...this.staticAnalysisResults);
                }
            }

            // step 4: perform deep code analysis
            if (deepAnalysisEnabled && this.staticResults.length > 0) {
                Logger.essential("[ENGINE] Starting deep analysis...");
                this.deepAnalysisResults = await this.orchestratorAgent.start(globals.workflows, this.staticAnalysisResults);

                if(this.deepAnalysisResults) {
                    this.results.push(...this.deepAnalysisResults);
                }
            }

            this.fileUtil.saveResults(this.results);

            Logger.essential("[ENGINE] Execution completed.");
        } catch (error) {
            Logger.error("[ENGINE ERROR]", error);
            throw error;
        }
    }
}

module.exports = Engine;
