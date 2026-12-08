
const path = require("path");
const { exec, spawn } = require("child_process");
const util = require("util");
const fs = require("fs");
const { createRequire } = require("module");
const { pathToFileURL } = require("url");

class ExecUtil {
    constructor() {
        this.baseDir = path.join(process.cwd(), ".deeplyzer");
        this.execAsync = util.promisify(exec);

        this.packageRequire = createRequire(
            path.join(this.baseDir, "package.json")
        );

        this.platform = process.platform;
        this.shell = this._getShell();

        // Background command -> accumulated output
        this.backgroundCommandOutput = new Map();

        // Background command -> child process
        this.processes = new Map();
    }

    async exec(command, id = "", detached = false) {
        let cwd = this.baseDir;

        if (id) {
            cwd = path.join(this.baseDir, "src", id);
            fs.mkdirSync(cwd, { recursive: true });
        }

        if (detached) {
            return this._spawn(command, cwd);
        }

        return this._exec(command, cwd);
    }

    async _exec(command, cwd) {
        try {
            const child = await this.execAsync(command, {
                cwd,
                shell: this.shell,
                windowsHide: true,
                maxBuffer: 10 * 1024 * 1024
            });

            const { stdout, stderr } = await child;

            if (stdout) process.stdout.write(stdout);
            if (stderr) process.stderr.write(stderr);

            return {
                success: true,
                pid: child.child.pid,
                stdout,
                stderr                
            };

        } catch (error) {
            console.error(`[COMMAND ERROR] ${error.message}`);

            return {
                success: false,
                pid: error.child?.pid || null,
                stdout: error.stdout || "",
                stderr: error.stderr || "",
                error: error.message
            };
        }
    }

    _spawn(command, cwd) {
        return new Promise((resolve) => {
            try {
                this.backgroundCommandOutput.set(command, "");

                const child = spawn(command, {
                    cwd,
                    shell: this.shell,
                    windowsHide: true,
                    detached: true,
                    stdio: ["ignore", "pipe", "pipe"]
                });

                this.processes.set(command, child);

                const appendOutput = (data) => {
                    const current =
                        this.backgroundCommandOutput.get(command) || "";

                    const output = data.toString();

                    this.backgroundCommandOutput.set(
                        command,
                        current + output
                    );

                    process.stdout.write(output);
                };

                child.stdout.on("data", appendOutput);
                child.stderr.on("data", appendOutput);

                child.on("error", (error) => {
                    const current =
                        this.backgroundCommandOutput.get(command) || "";

                    this.backgroundCommandOutput.set(
                        command,
                        current + `\n[PROCESS ERROR] ${error.message}`
                    );

                    this.processes.delete(command);
                });

                child.on("close", (code, signal) => {
                    this.processes.delete(command);

                    const current =
                        this.backgroundCommandOutput.get(command) || "";

                    this.backgroundCommandOutput.set(
                        command,
                        current + `\n[PROCESS EXIT] code=${code}, signal=${signal}`
                    );
                });

                child.on("spawn", () => {
                    resolve({
                        success: true,
                        pid: child.pid,
                        detached: true,
                        stdout,
                        stderr
                    });
                });

            } catch (error) {
                resolve({
                    success: false,
                    stdout: "",
                    stderr: "",
                    error: error.message
                });
            }
        });
    }

    async killProcesses(pids = []) {
        const results = [];

        for (const pid of pids) {
            try {
                if (this.platform === "win32") {
                    await this.execAsync(`taskkill /PID ${pid} /T /F`, {
                        shell: this.shell,
                        windowsHide: true
                    });
                } else {
                    process.kill(-pid, "SIGTERM");
                }

                results.push({ pid, success: true });

            } catch (error) {
                results.push({
                    pid,
                    success: false,
                    error: error.message
                });
            }
        }

        return results;
    }

    getCommandOutput(command) {
        return this.backgroundCommandOutput.get(command) || "";
    }

    getRunningProcesses() {
        return [...this.processes.keys()];
    }

    async installPackage(packageName) {
        try {
            fs.mkdirSync(this.baseDir, { recursive: true });

            const { stdout, stderr } = await this.execAsync(
                `npm install ${packageName} --no-save`,
                {
                    cwd: this.baseDir,
                    shell: this.shell,
                    windowsHide: true,
                    maxBuffer: 10 * 1024 * 1024
                }
            );

            if (stdout) process.stdout.write(stdout);
            if (stderr) process.stderr.write(stderr);

            return { success: true };

        } catch (error) {
            return {
                success: false,
                error: "Package installation failed: " + error.message
            };
        }
    }

    async loadPackage(packageName) {
        try {
            const modulePath = this.packageRequire.resolve(packageName);

            const module = await import(
                pathToFileURL(modulePath).href
            );

            return {
                success: true,
                module: module.default || module
            };

        } catch (error) {
            return {
                success: false,
                error: "Package loading failed: " + error.message
            };
        }
    }

    async createInstance(packageName, className, ...args) {
        try {
            const modulePath = this.packageRequire.resolve(packageName);

            const importedModule = await import(
                pathToFileURL(modulePath).href
            );

            // Support named exports and default exports
            const exports = importedModule.default
                ? { ...importedModule, ...importedModule.default }
                : importedModule;

            const TargetClass = exports[className];

            if (typeof TargetClass !== "function") {
                throw new Error(`Class not found: ${className}`);
            }

            const instance = new TargetClass(...args);

            return {
                success: true,
                instance
            };

        } catch (error) {
            return {
                success: false,
                error: "Instance creation failed: " + error.message
            };
        }
    }

    _getShell() {
        switch (this.platform) {
            case "win32":
                return "powershell.exe";

            case "darwin":
                return "/bin/zsh";

            case "linux":
                return "/bin/bash";

            default:
                throw new Error(
                    `Unsupported operating system: ${this.platform}`
                );
        }
    }
}

module.exports = new ExecUtil();
