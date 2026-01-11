// src/core/Archiver.ts

import fs from 'fs-extra';
import path from 'path';
import archiver from 'archiver';
import { Project } from '../types';

export class Archiver {

    // Fixed Ignore List
    private defaultIgnores = [
        '**/.DS_Store'
    ];

    /**
     * Archives the project in .tar.gz format
     */
    public async freeze(project: Project, archiveDir: string, userIgnores: string[] = []): Promise<string> {

        // 1. Prepare ignore list
        const finalIgnoreList = [...this.defaultIgnores, ...userIgnores];

        // 2. Create directory
        await fs.ensureDir(archiveDir);

        const date = new Date().toISOString().split('T')[0];
        const fileName = `${project.name}_${date}.tar.gz`;
        const outputPath = path.join(archiveDir, fileName);

        return new Promise((resolve, reject) => {
            // Output file (Stream)
            const output = fs.createWriteStream(outputPath);

            // Archive object
            const archive = archiver('tar', {
                gzip: true,
                zlib: { level: 9 }
            });

            // --- EVENT LISTENERS (ERROR HANDLING) ---

            // When process finishes successfully
            output.on('close', () => {
                resolve(outputPath);
            });

            output.on('error', (err) => {
                reject(err);
            });

            // If critical error occurs
            archive.on('error', (err: archiver.ArchiverError) => {
                reject(err);
            });

            // If warning occurs (e.g. No permission to read file but can continue)
            archive.on('warning', (err: archiver.ArchiverError) => {
                if (err.code === 'ENOENT') {
                    // File not found warning, not critical, log and continue
                    console.warn('Archive warning:', err.message);
                } else {
                    reject(err);
                }
            });

            // Pipe stream
            archive.pipe(output);

            // --- ADD FILES ---
            try {
                archive.glob('**/*', {
                    cwd: project.path,
                    ignore: finalIgnoreList,
                    dot: true // Include files like .env
                });

                // Finalize process
                archive.finalize();

            } catch (err: unknown) {
                // If a synchronous error occurs during glob, reject promise
                reject(err);
            }
        });
    }
}

export default new Archiver();