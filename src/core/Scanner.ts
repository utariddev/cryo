// src/core/Scanner.ts

import path from 'path';
import fs from 'fs-extra';
import fg from 'fast-glob';
import chalk from 'chalk';
import { Project, ProjectType } from '../types';

export class Scanner {

    // Fixed indicators
    private indicators: Record<string, ProjectType> = {
        'package.json': 'nodejs',
        'pubspec.yaml': 'flutter',
        'pom.xml': 'java-maven',
        'build.gradle': 'java-gradle',
        'requirements.txt': 'python', // Python
        'Pipfile': 'python',          // Python (Pipenv)
        'pyproject.toml': 'python',   // Python (Modern)
        'Cargo.toml': 'rust',         // Rust
        'composer.json': 'php',       // PHP
        'Podfile': 'swift',           // iOS (CocoaPods)
        'Package.swift': 'swift',     // iOS (SPM)
    };

    // Build/Artifact folders (For existence check)
    private buildFolders: Record<string, string[]> = {
        'nodejs': ['dist', 'build', '.next', '.nuxt', 'coverage'],
        'flutter': ['build', '.dart_tool'],
        'java-maven': ['target'],
        'java-gradle': ['build'],
        'python': ['venv', '.venv', 'env', '__pycache__', 'dist', 'build'],
        'rust': ['target'],
        'dotnet': ['bin', 'obj'],
        'php': ['vendor'],
        'swift': ['Pods', 'build', 'DerivedData']
    };

    public async scan(scanPaths: string[], ignorePatterns: string[] = []): Promise<Project[]> {
        let rawProjects: Project[] = [];

        for (const rootPath of scanPaths) {
            // Expanded glob patterns
            const entries = await fg(
                [
                    '**/package.json', '**/pubspec.yaml', '**/pom.xml', '**/build.gradle', // Existing
                    '**/requirements.txt', '**/Pipfile', '**/pyproject.toml',              // Python
                    '**/Cargo.toml',                                                       // Rust
                    '**/*.csproj', '**/*.sln',                                             // .NET (Wildcard)
                    '**/composer.json',                                                    // PHP
                    '**/Podfile', '**/Package.swift'                                       // Swift
                ],
                {
                    cwd: rootPath,
                    ignore: [
                        '**/node_modules/**', '**/.git/**', '**/build/**', '**/dist/**', '**/target/**',
                        '**/vendor/**', '**/Pods/**', '**/bin/**', '**/obj/**', '**/venv/**', // Ignore list expanded
                        ...ignorePatterns
                    ],
                    absolute: true,
                    deep: 5 // Increased depth slightly
                }
            );

            for (const entryPath of entries) {
                const projectDir = path.dirname(entryPath);
                const fileName = path.basename(entryPath);

                // Do not add the same project again (different indicator)
                if (rawProjects.some(p => p.path === projectDir)) continue;

                // TYPE DETECTION (Advanced)
                let type: ProjectType = 'unknown';

                // 1. Fixed name check
                if (this.indicators[fileName]) {
                    type = this.indicators[fileName];
                }
                // 2. Extension check (.csproj, .sln)
                else if (fileName.endsWith('.csproj') || fileName.endsWith('.sln')) {
                    type = 'dotnet';
                }

                if (type === 'unknown') continue;

                const lastModified = await this.getRealModificationDate(projectDir, type, entryPath);
                const buildInfo = await this.checkBuildStatus(projectDir, type);

                rawProjects.push({
                    path: projectDir,
                    name: path.basename(projectDir),
                    type: type,
                    lastModified: lastModified,
                    buildInfo: buildInfo
                });
            }
        }

        const cleanProjects = this.filterNestedProjects(rawProjects);
        return cleanProjects.sort((a, b) => b.lastModified.getTime() - a.lastModified.getTime());
    }

    private async getRealModificationDate(projectDir: string, type: ProjectType, indicatorFile: string): Promise<Date> {
        // Source code folders
        const srcMap: Partial<Record<ProjectType, string>> = {
            'nodejs': 'src',
            'java-maven': 'src',
            'java-gradle': 'src',
            'flutter': 'lib',
            'rust': 'src',
            'php': 'app', // Laravel usually uses app
            'swift': 'Sources', // SPM usually uses Sources
            // Python and Dotnet can be at root or complex, default fallback
        };

        const sourceFolder = srcMap[type];

        if (sourceFolder) {
            const sourcePath = path.join(projectDir, sourceFolder);
            try {
                if (await fs.pathExists(sourcePath)) {
                    const stats = await fs.stat(sourcePath);
                    return stats.mtime;
                }
            } catch (e: any) {
                console.warn(chalk.yellow(`\n[WARNING] Scan warning (Date): ${sourcePath} - ${e.message}`));
            }
        }

        const stats = await fs.stat(indicatorFile);
        return stats.mtime;
    }

    private async checkBuildStatus(projectPath: string, type: ProjectType): Promise<Project['buildInfo']> {
        const potentialFolders = this.buildFolders[type] || [];
        for (const folderName of potentialFolders) {
            const fullPath = path.join(projectPath, folderName);
            try {
                if (await fs.pathExists(fullPath)) {
                    const stats = await fs.stat(fullPath);
                    return { exists: true, path: folderName, lastBuilt: stats.mtime };
                }
            } catch (e: any) {
                console.warn(chalk.yellow(`\n[WARNING] Scan warning (Build): ${fullPath} - ${e.message}`));
            }
        }
        return { exists: false };
    }

    private filterNestedProjects(projects: Project[]): Project[] {
        projects.sort((a, b) => a.path.length - b.path.length);
        const result: Project[] = [];
        for (const p of projects) {
            const isNested = result.some(parent =>
                p.path.startsWith(parent.path + path.sep) || p.path === parent.path
            );
            if (!isNested) result.push(p);
        }
        return result;
    }
}

export default new Scanner();