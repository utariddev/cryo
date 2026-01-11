// src/core/Cleaner.ts

import fs from 'fs-extra';
import path from 'path';
import { Project } from '../types';
import chalk from 'chalk';
import { exec } from 'child_process';
import util from 'util';

const execAsync = util.promisify(exec);

export class Cleaner {

    // Define what to delete
    private targetFolders: Record<string, string[]> = {
        // Old
        'nodejs': ['node_modules', 'dist', '.next', '.nuxt', 'coverage', '.turbo'],
        'flutter': ['build', '.dart_tool', 'android/.gradle', 'ios/Pods'],
        'java-maven': ['target'],
        'java-gradle': ['build', '.gradle'],

        // Newly Added
        'python': ['__pycache__', 'venv', '.venv', 'env', 'build', 'dist', '.pytest_cache', '*.egg-info'],
        'rust': ['target'],
        'dotnet': ['bin', 'obj'],
        'php': ['vendor'],
        'swift': ['Pods', 'build', 'DerivedData', '.build']
    };

    public async calculateSize(project: Project): Promise<number> {
        const targets = this.targetFolders[project.type] || [];
        let totalSize = 0;

        for (const folder of targets) {
            const folderPath = path.join(project.path, folder);
            if (fs.existsSync(folderPath)) {
                totalSize += await this.getFolderSize(folderPath);
            }
        }
        return parseFloat((totalSize / 1024 / 1024).toFixed(2));
    }

    private async getFolderSize(dirPath: string): Promise<number> {
        // Optimization: Use 'du' on Linux/macOS
        if (process.platform !== 'win32') {
            try {
                // -s: summary, -k: kilobytes (1024 bytes blocks)
                const { stdout } = await execAsync(`du -sk "${dirPath}"`);
                const match = stdout.match(/^(\d+)/);
                if (match && match[1]) {
                    // Convert KB to Bytes
                    return parseInt(match[1], 10) * 1024;
                }
            } catch (e) {
                // Fallback to recursive method if 'du' fails
            }
        }
        return this.getFolderSizeRecursive(dirPath);
    }

    private async getFolderSizeRecursive(dirPath: string): Promise<number> {
        let size = 0;
        try {
            const files = await fs.readdir(dirPath);
            for (const file of files) {
                const filePath = path.join(dirPath, file);
                const stats = await fs.stat(filePath);
                if (stats.isDirectory()) {
                    size += await this.getFolderSizeRecursive(filePath);
                } else {
                    size += stats.size;
                }
            }
        } catch (e: any) {
            console.warn(chalk.yellow(`\n[WARNING] Clean warning (Size Calc): ${dirPath} - ${e.message}`));
            return 0;
        }
        return size;
    }

    public async clean(project: Project, options: { dryRun?: boolean } = {}): Promise<boolean> {
        const targets = this.targetFolders[project.type];
        if (!targets) return false;

        const isDryRun = options.dryRun === true;
        if (isDryRun) {
            console.log(chalk.blue(`\n[DRY RUN] Simulating clean for ${project.name}:`));
        }

        try {
            for (const folder of targets) {
                const targetPath = path.join(project.path, folder);
                if (fs.existsSync(targetPath)) {
                    if (isDryRun) {
                        const size = await this.getFolderSize(targetPath);
                        const sizeStr = (size / 1024 / 1024).toFixed(2);
                        console.log(chalk.gray(` - Would delete: ${folder} (~${sizeStr} MB)`));
                    } else {
                        await fs.remove(targetPath);
                    }
                }
            }
            return true;
        } catch (error) {
            console.error(chalk.red(`Clean error (${project.name}):`), error);
            return false;
        }
    }
}

export default new Cleaner();