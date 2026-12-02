#!/usr/bin/env node

const Engine = require("./engine");
const Logger = require('./utils/logger');
const FileUtil = require('./utils/fileUtil');
const globals = require("./globals");
const fs = require("fs");
const path = require("path");

async function run(configPath) {
    // Handle commands
    if (configPath === "clear-graphs") {
        const fileUtil = new FileUtil();
        fileUtil.removeFiles("graph");
        return;
    }

    globals.config = _loadConfig(configPath);

    Logger.init();

    const engine = new Engine();
    await engine.run();
}

// Export for require()
module.exports = run;

// Console execution
if (require.main === module) {
    (async () => {
        try {
            await run(process.argv[2]);
        } catch (error) {
            console.error(`[ERROR] ${error.message}`);
            process.exitCode = 1;
        }
    })();
}

function _loadConfig(configPath) {
    if (!configPath) {
        throw new Error("Configuration file path or command is required.");
    }

    const resolvedPath = path.resolve(configPath);

    if (!fs.existsSync(resolvedPath)) {
        throw new Error(`Configuration file not found: ${resolvedPath}`);
    }

    const configContent = fs.readFileSync(resolvedPath, "utf8");
    const config = JSON.parse(configContent);

    if (!config || typeof config !== "object" || Array.isArray(config)) {
        throw new Error("Configuration must be a valid JSON object.");
    }

    return config;
}