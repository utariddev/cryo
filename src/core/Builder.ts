// src/core/Builder.ts

import { spawn } from 'child_process';
import fs from 'fs-extra';
import path from 'path';
import os from 'os';
import { Project } from '../types';

export class Builder {

    public async build(project: Project): Promise<void> {
        // Java/Gradle Permission Fix
        // On Linux/Mac, ensure gradlew is executable
        if (process.platform !== 'win32' && project.type === 'java-gradle') {
            const gradlewPath = path.join(project.path, 'gradlew');
            try {
                if (await fs.pathExists(gradlewPath)) await fs.chmod(gradlewPath, 0o755);
            } catch (e) { }
        }

        const steps = this.getBuildSteps(project);
        if (steps.length === 0) return;

        for (const step of steps) {
            await this.runStep(project.path, step.cmd, step.args);
        }
    }

    private runStep(cwd: string, cmd: string, args: string[]): Promise<void> {
        return new Promise((resolve, reject) => {
            const child = spawn(cmd, args, {
                cwd,
                shell: false, // Security improvement
                stdio: 'inherit'
            });

            child.on('close', (code) => {
                if (code === 0) resolve();
                else reject(new Error(`Command "${cmd}" exited with code ${code}`));
            });

            child.on('error', (err) => reject(err));
        });
    }

    private getBuildSteps(project: Project): { cmd: string, args: string[] }[] {
        const isWin = process.platform === 'win32';
        const fail: { cmd: string, args: string[] }[] = [];

        // Helper for script based tools on Windows
        const cmd = (name: string) => isWin ? `${name}.cmd` : name;
        const bat = (name: string) => isWin ? `${name}.bat` : name;

        switch (project.type) {
            // Node.js
            case 'nodejs': return this.getNodeSteps(project.path, isWin);

            // Flutter
            case 'flutter':
                // flutter is usually a batch file on windows or shell script on linux/mac
                // but spawn('flutter') might need '.bat' on windows if shell=false
                return [{ cmd: isWin ? 'flutter.bat' : 'flutter', args: ['pub', 'get'] }];

            // Java
            case 'java-maven':
                return [{ cmd: cmd('mvn'), args: ['clean', 'install', '-DskipTests'] }];

            case 'java-gradle':
                const gradlew = isWin ? 'gradlew.bat' : './gradlew';
                return [{ cmd: gradlew, args: ['build', '-x', 'test'] }];

            // Python
            case 'python':
                if (fs.existsSync(path.join(project.path, 'requirements.txt'))) {
                    // pip is usually exe on windows
                    return [{ cmd: 'pip', args: ['install', '-r', 'requirements.txt'] }];
                }
                if (fs.existsSync(path.join(project.path, 'Pipfile'))) {
                    return [{ cmd: 'pipenv', args: ['install'] }];
                }
                return fail;

            // Rust
            case 'rust': return [{ cmd: 'cargo', args: ['build'] }];

            // .NET
            case 'dotnet': return [{ cmd: 'dotnet', args: ['build'] }];

            // PHP
            case 'php': return [{ cmd: cmd('composer'), args: ['install'] }];

            // Swift
            case 'swift':
                if (fs.existsSync(path.join(project.path, 'Podfile'))) {
                    return [{ cmd: 'pod', args: ['install'] }];
                }
                return [{ cmd: 'swift', args: ['build'] }];

            default: return fail;
        }
    }

    private getNodeSteps(projectPath: string, isWin: boolean): { cmd: string, args: string[] }[] {
        const cmd = (name: string) => isWin ? `${name}.cmd` : name;

        if (fs.existsSync(path.join(projectPath, 'pnpm-lock.yaml'))) {
            return [
                { cmd: cmd('pnpm'), args: ['install'] },
                { cmd: cmd('pnpm'), args: ['build'] }
            ];
        }
        if (fs.existsSync(path.join(projectPath, 'yarn.lock'))) {
            return [
                { cmd: cmd('yarn'), args: ['install'] },
                { cmd: cmd('yarn'), args: ['build'] }
            ];
        }
        return [
            { cmd: cmd('npm'), args: ['install'] },
            { cmd: cmd('npm'), args: ['run', 'build'] }
        ];
    }
}

export default new Builder();
