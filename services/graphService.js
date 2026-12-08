const FileUtil = require('../utils/fileUtil');
const IdUtil = require('../utils/idUtil');
const LLM = require("../llm/llm");
const PromptsUtil = require('../utils/promptsUtil');
const HashUtil = require('../utils/hashUtil');
const Logger = require('../utils/logger');
const globals = require("../globals");
const path = require("path");
const cliProgress = require("cli-progress");

class GraphService {
    constructor() {
        this.fileUtil = new FileUtil();
        this.llm = new LLM(globals.config.llm);
        globals.graphs = [];
        this.updatedPaths = [];

        this.batchSize = globals.config.batch_size ?? 10;
    }

    hasUpdates() {
        return this.updatedPaths.length > 0;
    }

    async buildGraphs() {
        Logger.essential("Finding source exclusions");
        await this._identifyExclusions();

        Logger.essential("Building nodes is in-progress");
        await this._loadGraphs();

        await this._buildNodes();

        if(this.hasUpdates()) {
            Logger.essential("Connecting external edges");
            await this._buildExternalEdges();
        }
    }

    async _identifyExclusions() {
        const sources = this.fileUtil.readPaths(globals.config.sources, globals.config["source_exclusions"]);
        const folders = [...new Set(sources.flatMap(source => [source.path, path.dirname(source.path)]))];

        let prompt = PromptsUtil.read("graph.source_exclusions");
        prompt = prompt.replaceAll("***PATHS***", JSON.stringify(folders));
        Logger.detailed(prompt);

        const response = await this.llm.generate({ prompt: prompt, json: true });
        Logger.detailed(JSON.stringify(response));

        this.additionalExclusions = response.exclusions;
    }

    async _buildNodes() {
        const sourceFiles = globals.config.sources;

        const exclusions = [...new Set([
            "**/.*", "**/*.css", "**/*.sass",
            "**/*.png", "**/*.jpg", "**/*.jpeg", "**/*.gif", "**/*.bmp",
            "**/*.webp", "**/*.svg", "**/*.ico", "**/*.tif", "**/*.tiff",
            ...(globals.config.source_exclusions || []),
            ...(this.additionalExclusions || [])
        ])];

        this.sources = this.fileUtil.readPaths(sourceFiles, exclusions);

        this.updatedPaths = [];

        const total = this.sources.length;
        let completed = 0;

        const progressBar = new cliProgress.SingleBar({
            format: 'Building Nodes |{bar}| {percentage}% | {value}/{total}',
            barCompleteChar: '\u2588',
            barIncompleteChar: '\u2591',
            barsize: 25,
            hideCursor: true
        }, cliProgress.Presets.shades_classic);

        progressBar.start(total, 0);

        try {
            for (let i = 0; i < total; i += this.batchSize) {
                const batch = this.sources.slice(i, i + this.batchSize);

                const results = await Promise.all(
                    batch.map(async (source) => {
                        try {
                            const hash = HashUtil.hashFile(source.path);

                            const existingGraph = globals.graphs.find(
                                item => item.file.path === source.path
                            );

                            // Skip unchanged files
                            if (existingGraph && existingGraph.file.hash === hash) {
                                return null;
                            }

                            // Track new and modified files
                            this.updatedPaths.push(source.path);

                            let prompt = PromptsUtil.read("graph.build_nodes");

                            prompt = prompt.replaceAll("***CONTENT***", JSON.stringify(source.content));

                            prompt = prompt.replaceAll("ID-PREFIX", IdUtil.generate());

                            Logger.detailed(prompt);

                            const graph = await this.llm.generate({ prompt, json: true });

                            Logger.detailed(JSON.stringify(graph));

                            const graphPath = `./graph/${IdUtil.generate()}.json`;

                            source.purpose = graph.purpose;

                            const sourceJson = {
                                file: path.basename(source.path),
                                path: source.path,
                                purpose: graph.purpose,
                                hash
                            };

                            this.fileUtil.saveJSON(graphPath, {
                                file: sourceJson,
                                graph: { nodes: graph.nodes, edges: graph.edges }
                            });

                            return {
                                graphPath,
                                file: { ...source, hash },
                                graph: { nodes: graph.nodes, edges: graph.edges }
                            };
                        } finally {
                            completed++;
                            progressBar.update(completed);
                        }
                    })
                );

                globals.graphs.push(...results.filter(Boolean));
            }
        } finally {
            progressBar.stop();
        }
    }

    async _buildExternalEdges() {
        const progressBar = new cliProgress.SingleBar({
            format: 'Building External Edges |{bar}| {percentage}% | {value}/{total} files | {filename}',
            barCompleteChar: '\u2588',
            barIncompleteChar: '\u2591',
            hideCursor: true
        });

        const totalFiles = globals.graphs.length;

        progressBar.start(totalFiles, 0, { filename: '' });

        try {
            for (let i = 0; i < totalFiles; i += this.batchSize) {
                const batch = globals.graphs.slice(i, i + this.batchSize);

                await Promise.all(
                    batch.map(async (sourceGraph) => {
                        const sourceFile = sourceGraph.file.path;

                        try {
                            // Group candidates by source node ID
                            const candidateGroups = new Map();

                            for (const node of sourceGraph.graph.nodes) {
                                const patterns = node.external_dependants || [];

                                if (!patterns.length) continue;

                                const matches = this._searchSources(patterns, sourceFile);

                                for (const match of matches) {
                                    const candidateNodes = this._findCandidateNodes(match);

                                    if (!candidateNodes.length) continue;

                                    if (!candidateGroups.has(node.id)) {
                                        candidateGroups.set(node.id, {
                                            source: {
                                                id: node.id,
                                                source: this._getNodeSource(sourceFile, node)
                                            },
                                            candidate: []
                                        });
                                    }

                                    const group = candidateGroups.get(node.id);

                                    const existingIds = new Set(group.candidate.map(candidate => candidate.id));

                                    for (const candidate of candidateNodes) {
                                        if (candidate.id === node.id) continue;
                                        if (existingIds.has(candidate.id)) continue;

                                        group.candidate.push({
                                            id: candidate.id,
                                            source: this._getNodeSource(candidate.file, candidate)
                                        });

                                        existingIds.add(candidate.id);
                                    }
                                }
                            }

                            const candidates = Array.from(candidateGroups.values())
                                .filter(group => group.candidate.length > 0);

                            if (candidates.length) {
                                Logger.detailed("Connecting edges: " + sourceGraph.file.path);

                                let prompt = PromptsUtil.read("graph.resolve_edges");

                                prompt = prompt.replaceAll("***CANDIDATES***", JSON.stringify(candidates));
                                
                                Logger.detailed("Connect edges prompt: " + prompt);
                                
                                const result = await this.llm.generate({ prompt: prompt, json: true });

                                Logger.detailed("Connect edges response: " + JSON.stringify(result));

                                // Process all identified dependencies
                                const edgeKeys = new Set(sourceGraph.graph.edges.map(edge => `${edge.node1}:${edge.node2}`));

                                for (const match of result?.matches || []) {
                                    const { sourceNodeId, selectedNodeId } = match;

                                    if (!sourceNodeId || !selectedNodeId) continue;

                                    const edgeKey = `${sourceNodeId}:${selectedNodeId}`;

                                    if (edgeKeys.has(edgeKey)) continue;

                                    sourceGraph.graph.edges.push({
                                        node1: sourceNodeId,
                                        node2: selectedNodeId
                                    });

                                    edgeKeys.add(edgeKey);
                                }
                            }

                            // Save updated graph
                            const sourceJson = {
                                file: path.basename(sourceGraph.file.path),
                                path: sourceGraph.file.path,
                                purpose: sourceGraph.file.purpose,
                                hash: sourceGraph.file.hash
                            };

                            this.fileUtil.saveJSON(sourceGraph.graphPath, {
                                file: sourceJson,
                                graph: sourceGraph.graph
                            });

                        } catch (error) {
                            console.error(
                                `Failed to build external edges for ${sourceFile}:`,
                                error
                            );
                        } finally {
                            progressBar.increment({
                                filename: path.basename(sourceFile)
                            });
                        }
                    })
                );
            }
        } finally {
            progressBar.stop();
        }
    }

    _getNodeSource(filePath, node) {
        const source = this.sources.find(
            item => item.path === filePath
        );

        if (!source) return "";

        return source.content
            .split(/\r?\n/)
            .slice(node.startLine - 1, node.endLine)
            .join("\n");
    }

    _searchSources(searchTerms, sourceFile) {
        const matches = [];

        for (const source of this.sources) {

            // Never search the current source file
            if (source.path === sourceFile) continue;

            const lines = source.content.split(/\r?\n/);

            for (let i = 0; i < lines.length; i++) {
                for (const term of searchTerms) {

                    // Search for literal text (case-sensitive)
                    if (!term || !lines[i].includes(term)) continue;

                    matches.push({
                        file: source.path,
                        line: i + 1,
                        matchedText: term,
                        sourceLine: lines[i].trim()
                    });
                }
            }
        }

        // Remove duplicate matches
        return [
            ...new Map(
                matches.map(match => [
                    `${match.file}:${match.line}:${match.matchedText}`,
                    match
                ])
            ).values()
        ];
    }

    _findCandidateNodes(match) {
        const candidates = [];

        const source = this.sources.find(
            item => item.path === match.file
        );

        if (!source) return candidates;

        const lines = source.content.split(/\r?\n/);

        for (const sourceGraph of globals.graphs) {
            if (sourceGraph.file.path !== match.file) continue;
            for (const node of sourceGraph.graph.nodes) {
                if (
                    match.line >= node.startLine &&
                    match.line <= node.endLine
                ) {
                    candidates.push({
                        ...node,
                        file: sourceGraph.file.path,
                        nodeText: lines.slice(
                            node.startLine - 1,
                            node.endLine
                        ).join("\n")
                    });
                }
            }
        }

        return candidates;
    }

    async _loadGraphs() {
        globals.graphs = [];
        this.sources = [];

        const graphFiles = this.fileUtil.readPaths([
            path.join(this.fileUtil.baseDir, "graph")
        ]);

        for (const file of graphFiles) {
            if (!file.filename.endsWith(".json")) continue;

            const data = this.fileUtil.loadJSON(
                path.join("graph", file.filename)
            );

            if (!data?.file || !data?.graph) continue;

            globals.graphs.push({
                graphPath: path.join("graph", file.filename),
                file: data.file,
                graph: data.graph
            });

            this.sources.push(data.file);
        }
    }
}

module.exports = GraphService;