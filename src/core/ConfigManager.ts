// src/core/ConfigManager.ts

import fs from 'fs-extra';
import path from 'path';
import os from 'os';
import chalk from 'chalk';
import { CryoConfig } from '../types';
import { spawn } from 'child_process';

const CONFIG_DIR = path.join(os.homedir(), '.cryo');
const PROFILES_DIR = path.join(CONFIG_DIR, 'profiles');

export class ConfigManager {
    constructor() {
        // Ensure directories exist
        fs.ensureDirSync(PROFILES_DIR);
    }

    private getSafeName(name: string): string {
        return name.replace(/[^a-z0-9]/gi, '-').toLowerCase();
    }

    public getProfile(profileName: string = 'default'): CryoConfig {
        const safeName = this.getSafeName(profileName);
        const profilePath = path.join(PROFILES_DIR, `${safeName}.json`);

        if (!fs.existsSync(profilePath)) {
            if (profileName === 'default') {
                return this.createDefaultProfile();
            }
            throw new Error(`Profile not found: ${profileName}`);
        }

        try {
            return fs.readJsonSync(profilePath) as CryoConfig;
        } catch (error) {
            console.error(chalk.red('Config file unreachable or corrupted!'));
            process.exit(1);
        }
    }

    private createDefaultProfile(): CryoConfig {
        const defaultConfig: CryoConfig = {
            profileName: "Default",
            scanPaths: [process.cwd()],
            ignoredPaths: [],
            archivePath: path.join(os.homedir(), 'Cryo_Archives')
        };

        const filePath = path.join(PROFILES_DIR, 'default.json');
        fs.writeJsonSync(filePath, defaultConfig, { spaces: 2 });
        console.log(chalk.green(' Default profile (~/.cryo/profiles/default.json) created.'));

        return defaultConfig;
    }

    public listProfiles(): string[] {
        if (!fs.existsSync(PROFILES_DIR)) return [];
        return fs.readdirSync(PROFILES_DIR)
            .filter(file => file.endsWith('.json'))
            .map(file => file.replace('.json', ''));
    }


    /**
     * Saves a new profile to disk.
     */
    public saveProfile(profileName: string, config: CryoConfig): void {
        // Clean up the file name (replace spaces with hyphens, remove invalid characters)
        const safeName = this.getSafeName(profileName);
        const filePath = path.join(PROFILES_DIR, `${safeName}.json`);

        try {
            fs.writeJsonSync(filePath, config, { spaces: 2 });
            console.log(chalk.green(` Profile created successfully: ${chalk.bold(filePath)}`));
        } catch (error: any) {
            console.error(chalk.red(`Error saving profile: ${error.message}`));
        }
    }

    public editProfile(profileName: string) {
        const safeName = this.getSafeName(profileName);
        const filePath = path.join(PROFILES_DIR, `${safeName}.json`);

        if (!fs.existsSync(filePath)) {
            console.log(chalk.red(`Error: Profile ${profileName} not found.`));
            return;
        }

        console.log(chalk.yellow(` Opening config file: ${filePath}`));

        // Command based on OS
        let command;
        let args = [filePath];

        switch (process.platform) {
            case 'win32': // Windows
                command = 'notepad';
                break;
            case 'darwin': // Mac
                command = 'open'; // Default editor
                args = ['-t', filePath]; // -t: force text editor
                break;
            default: // Linux
                command = 'xdg-open'; // Default opener
                break;
        }

        // Run command in background
        const child = spawn(command, args, {
            detached: true,
            stdio: 'ignore'
        });
        child.unref();
    }
    public deleteProfile(profileName: string): boolean {
        const safeName = this.getSafeName(profileName);
        const filePath = path.join(PROFILES_DIR, `${safeName}.json`);
        if (fs.existsSync(filePath)) {
            fs.removeSync(filePath);
            return true;
        }
        return false;
    }
}


export default new ConfigManager();