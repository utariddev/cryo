#!/usr/bin/env node
import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import inquirer from 'inquirer';
import figlet from 'figlet';
import fs from 'fs-extra';
import path from 'path';
import os from 'os';

import configManager from './core/ConfigManager';
import scanner from './core/Scanner';
import cleaner from './core/Cleaner';
import builder from './core/Builder';
import archiver from './core/Archiver';
import { Project, CryoConfig } from './types';
import EscapableList, { EscapableCheckbox, EscapableConfirm } from './core/Prompt';

// Register the custom prompt to handle ESC key
inquirer.registerPrompt('list', EscapableList);
inquirer.registerPrompt('checkbox', EscapableCheckbox);
inquirer.registerPrompt('confirm', EscapableConfirm);

// ============================================================
// CORE LOGIC (Shared between CLI and Interactive)
// ============================================================

function showLogo() {
    const logoText = figlet.textSync('CRYO', { font: 'Slant', horizontalLayout: 'fitted' });
    const lines = logoText.split('\n');

    console.log('');
    lines.forEach((line, i) => {
        let coloredLine = '';
        if (i < 2) coloredLine = chalk.cyan.bold(line);
        else if (i < 4) coloredLine = chalk.blue.bold(line);
        else coloredLine = chalk.blueBright.bold(line);

        if (i === lines.length - 2) {
            coloredLine += chalk.cyan('  v1.0.0');
        }

        console.log(coloredLine);
    });
    console.log('');
}

function showHeader(breadcrumb: string) {
    console.clear();
    showLogo();
    console.log('  ' + chalk.blue(' ') + chalk.dim(breadcrumb));
    //console.log('  ' + chalk.gray('━'.repeat(breadcrumb.length + 3)));
    console.log('');
}

async function resolveTarget(target: string): Promise<{ projects: Project[], config?: CryoConfig }> {
    // 1. Try as a Profile Name
    const profiles = configManager.listProfiles();
    const safeTarget = target.replace(/[^a-z0-9]/gi, '-').toLowerCase();

    if (profiles.includes(safeTarget)) {
        const config = configManager.getProfile(safeTarget);
        console.log(chalk.blue(`Loading profile: ${target}`));
        const projects = await scanner.scan(config.scanPaths);
        return { projects, config };
    }

    // 2. Try as a File Path
    const resolvedPath = path.resolve(target);
    if (fs.existsSync(resolvedPath)) {
        console.log(chalk.blue(`Scanning path: ${resolvedPath}`));
        const projects = await scanner.scan([resolvedPath]);
        return { projects };
    }

    throw new Error(`Target "${target}" is neither a valid profile nor a valid path.`);
}

async function runScan(target: string) {
    const { projects } = await resolveTarget(target);
    console.log(chalk.green(`\nFound ${projects.length} projects:`));
    projects.forEach(p => {
        console.log(` - ${chalk.bold(p.name)} (${p.type}) at ${chalk.gray(p.path)}`);
    });
}

async function runClean(target: string, options: { force?: boolean, dryRun?: boolean }) {
    const { projects } = await resolveTarget(target);
    if (projects.length === 0) {
        console.log(chalk.yellow('No projects found.'));
        return;
    }

    const isDryRun = options.dryRun === true;

    if (!options.force && !isDryRun) {
        const { confirm } = await inquirer.prompt([{
            type: 'confirm',
            name: 'confirm',
            message: `Are you sure you want to clean ${projects.length} projects?`,
            default: false
        }]);
        if (!confirm) {
            console.log(chalk.yellow('Operation cancelled.'));
            return;
        }
    }

    if (isDryRun) {
        for (const p of projects) {
            await cleaner.clean(p, { dryRun: true });
        }
        console.log(chalk.blue('\n[DRY RUN] Simulation complete. No files were deleted.'));
        return;
    }

    const spinner = ora('Cleaning...').start();
    for (const p of projects) {
        spinner.text = `Cleaning ${p.name}...`;
        await cleaner.clean(p);
    }
    spinner.succeed(`Cleaned ${projects.length} projects.`);
}

async function runBuild(target: string) {
    const { projects } = await resolveTarget(target);
    if (projects.length === 0) {
        console.log(chalk.yellow('No projects found.'));
        return;
    }

    console.log(chalk.yellow('\nStarting build process...'));
    const results = { success: [] as string[], fail: [] as string[] };

    for (const p of projects) {
        console.log(chalk.blue.bold(`\nBuilding: ${p.name}`));
        try {
            await builder.build(p);
            results.success.push(p.name);
        } catch (e) {
            console.log(chalk.red(`Failed to build ${p.name}`));
            results.fail.push(p.name);
        }
    }

    console.log(chalk.bold.underline('\nBuild Results:'));
    if (results.success.length > 0) console.log(chalk.green(`Success: ${results.success.join(', ')}`));
    if (results.fail.length > 0) console.log(chalk.red(`Failed: ${results.fail.join(', ')}`));
}

async function runBackup(target: string, options: { out?: string }) {
    const { projects, config } = await resolveTarget(target);
    if (projects.length === 0) {
        console.log(chalk.yellow('No projects found.'));
        return;
    }

    // Determine output directory: CLI Flag -> Profile Config -> Default
    let archiveDir = options.out;
    let ignores: string[] = [];

    if (!archiveDir && config) {
        archiveDir = config.archivePath;
        ignores = config.ignoredPaths || [];
    }
    if (!archiveDir) {
        archiveDir = path.join(os.homedir(), 'Cryo_Archives');
    }

    const spinner = ora('Backing up...').start();
    for (const p of projects) {
        spinner.text = `Archiving ${p.name}...`;
        try {
            await archiver.freeze(p, archiveDir, ignores);
        } catch (e: any) {
            spinner.fail(`Failed to backup ${p.name}: ${e.message}`);
        }
    }
    spinner.succeed(`Backup completed at: ${archiveDir}`);
}

// ============================================================
// INTERACTIVE HELPER FUNCTIONS (Wrapper around Core Logic)
// ============================================================

// Helper to select multiple projects via checkbox
async function selectProjects(projects: Project[], actionName: string, profileName: string): Promise<Project[]> {
    showHeader(`${actionName} Projects > ${profileName}`);
    const choices = projects.map(p => ({
        name: `${chalk.bold(p.name)} (${p.type}) - ${chalk.gray(p.lastModified.toLocaleDateString())}`,
        value: p,
        checked: false
    }));

    const { selected } = await inquirer.prompt([{
        type: 'checkbox',
        name: 'selected',
        message: 'Select projects:',
        choices: choices,
        pageSize: 20
    }]);

    return selected;
}

// Common function to Select Profile -> Scan Projects
// Returns null if the user goes back or cancels
async function prepareAndScan(actionLabel: string): Promise<{ projects: Project[], config: CryoConfig } | null> {
    const profiles = configManager.listProfiles();

    if (profiles.length === 0) {
        console.log(chalk.red('No profiles found. Please create one in "Profile Settings".'));
        await inquirer.prompt([{ type: 'input', name: 'wait', message: 'Press Enter to continue...' }]);
        return null;
    }

    showHeader(actionLabel);
    const { profileName } = await inquirer.prompt([{
        type: 'list',
        name: 'profileName',
        message: 'Select Profile:',
        choices: [
            { name: 'Back to Main Menu', value: 'back' },
            new inquirer.Separator(),
            ...profiles,
            new inquirer.Separator(),
            { name: 'Back to Main Menu', value: 'back' }
        ],
        default: 'default',
        pageSize: 20
    }]);

    if (profileName === 'back') {
        return null; // Go back to main loop
    }

    const config = configManager.getProfile(profileName);
    const spinner = ora(`Scanning: ${config.scanPaths}`).start();

    try {
        const projects = await scanner.scan(config.scanPaths);
        spinner.stop();

        if (projects.length === 0) {
            console.log(chalk.yellow('No projects found in this profile.'));
            await inquirer.prompt([{ type: 'input', name: 'wait', message: 'Press Enter to continue...' }]);
            return null;
        }

        return { projects, config };

    } catch (e) {
        spinner.fail('Scan failed.');
        return null;
    }
}

// ============================================================
// SINGLE PROJECT MANAGER
// ============================================================

async function manageProject(project: Project, config: CryoConfig) {
    while (true) {
        showHeader(`List Projects > ${config.profileName} > ${project.name}`);
        console.log(chalk.gray(`  Path: ${project.path}`));
        console.log(chalk.gray('  ' + '-'.repeat(40)));

        const { action } = await inquirer.prompt([{
            type: 'list',
            name: 'action',
            message: 'What do you want to do with this project?',
            choices: [
                { name: 'Clean (Delete Build Folders)', value: 'clean' },
                { name: 'Preview Clean (Simulation)', value: 'dryrun' },
                { name: 'Build (Rebuild)', value: 'build' },
                { name: 'Backup (Archive)', value: 'backup' },
                new inquirer.Separator(),
                { name: 'Back to List', value: 'back' }
            ]
        }]);

        if (action === 'back') break;

        if (action === 'dryrun') {
            await cleaner.clean(project, { dryRun: true });
            await inquirer.prompt([{ type: 'input', name: 'wait', message: '\nPress Enter to continue...' }]);
            continue;
        }

        if (action === 'clean') {
            const spinner = ora('Cleaning...').start();
            await cleaner.clean(project);
            spinner.succeed('Cleaned.');
            project.buildInfo = { exists: false };
            await new Promise(r => setTimeout(r, 1000));
        }

        if (action === 'build') {
            console.log(chalk.yellow(`\n Starting build process for ${project.name}...`));
            console.log(chalk.gray('--------------------------------------------------'));

            try {
                await builder.build(project);
                console.log(chalk.gray('--------------------------------------------------'));
                console.log(chalk.green(`\n ${project.name} built successfully!`));
                project.buildInfo = { exists: true, lastBuilt: new Date(), path: 'new' };
            } catch (e) {
                console.log(chalk.gray('--------------------------------------------------'));
                console.log(chalk.red(`\n Build failed.`));
            }
            await inquirer.prompt([{ type: 'input', name: 'wait', message: 'Press Enter...' }]);
        }

        if (action === 'backup') {
            const spinner = ora('Backing up...').start();
            try {
                await archiver.freeze(project, config.archivePath, config.ignoredPaths);
                spinner.succeed(`Backup created at: ${config.archivePath}`);
            } catch (e: any) {
                spinner.fail(`Backup failed: ${e.message}`);
            }
            await inquirer.prompt([{ type: 'input', name: 'wait', message: 'Press Enter...' }]);
        }
    }
}

// ============================================================
// INTERACTIVE ACTIONS
// ============================================================

async function actionList(projects: Project[], config: CryoConfig) {
    // Column Widths
    const colDate = 12;
    const colBuild = 30;
    const colType = 12;

    while (true) {
        showHeader(`List Projects > ${config.profileName}`);

        // Header row for the list
        console.log(
            '  ' +
            chalk.gray('Date'.padEnd(colDate)) +
            chalk.gray('Build Status'.padEnd(colBuild)) +
            chalk.gray('Type'.padEnd(colType)) +
            chalk.gray('Project Name')
        );
        console.log(chalk.gray('  ' + '-'.repeat(70)));

        // 1. Create Project List
        const projectChoices = projects.map(p => {
            const dateStr = p.lastModified.toLocaleDateString().padEnd(colDate);
            let buildStr = 'None'.padEnd(colBuild);

            if (p.buildInfo?.exists && p.buildInfo.lastBuilt) {
                const bDate = p.buildInfo.lastBuilt.toLocaleDateString();
                buildStr = `${bDate} (${p.buildInfo.path})`.padEnd(colBuild);
            }

            // Create plain text first for alignment, then colorize
            const typeStr = p.type.padEnd(colType);

            // Apply colors to the padded strings
            const coloredType = p.type === 'nodejs' ? chalk.cyan(typeStr) :
                p.type === 'flutter' ? chalk.blue(typeStr) :
                    p.type.includes('java') ? chalk.magenta(typeStr) : chalk.white(typeStr);

            const coloredBuild = buildStr.trim() === 'None' ? chalk.red(buildStr) : chalk.green(buildStr);

            return {
                name: `${chalk.gray(dateStr)}${coloredBuild}${coloredType}${chalk.bold(p.name)} ${chalk.gray('(' + p.path + ')')}`,
                value: p
            };
        });

        // 2. Merge Options (Back at top and bottom)
        const allChoices = [
            { name: ' .. Back to Main Menu', value: 'back' },
            new inquirer.Separator(),
            ...projectChoices,
            new inquirer.Separator(),
            { name: ' .. Back to Main Menu', value: 'back' }
        ];

        const { selectedProject } = await inquirer.prompt([{
            type: 'list',
            name: 'selectedProject',
            message: 'Select a project to manage (or Go Back):',
            choices: allChoices,
            pageSize: 20,
        }]);

        if (selectedProject === 'back') {
            break;
        }

        await manageProject(selectedProject, config);
    }
}

async function actionClean(projects: Project[], profileName: string) {
    const selected = await selectProjects(projects, 'Clean', profileName);
    if (selected.length === 0) return;

    const { mode } = await inquirer.prompt([{
        type: 'list',
        name: 'mode',
        message: `You selected ${selected.length} projects. How to proceed?`,
        choices: [
            { name: '🚀 Clean Projects NOW', value: 'real' },
            { name: '🔍 Preview Simulation (Dry Run)', value: 'dry' },
            { name: '❌ Cancel', value: 'cancel' }
        ]
    }]);

    if (mode === 'cancel') return;

    if (mode === 'dry') {
        showHeader(`Clean Projects > ${profileName} > Preview`);
        for (const p of selected) {
            await cleaner.clean(p, { dryRun: true });
        }
        console.log(chalk.blue('\n[DRY RUN] Simulation complete. No files were deleted.'));
        await inquirer.prompt([{ type: 'input', name: 'wait', message: 'Press Enter to continue...' }]);
        return;
    }

    const spinner = ora('Cleaning...').start();
    for (const p of selected) {
        spinner.text = `Cleaning ${p.name}...`;
        await cleaner.clean(p);
    }
    spinner.succeed('Cleaning completed.');
    await new Promise(r => setTimeout(r, 1000));
}

async function actionBuild(projects: Project[], profileName: string) {
    const selected = await selectProjects(projects, 'Build', profileName);
    if (selected.length === 0) return;

    console.log(chalk.yellow('\n  Streaming build output to terminal...\n'));

    const results = { success: [] as string[], fail: [] as string[] };

    for (const p of selected) {
        console.log(chalk.blue.bold(`\n Building: ${p.name}`));
        console.log(chalk.gray(`Path: ${p.path}`));
        console.log(chalk.gray('...'));

        try {
            await builder.build(p);
            results.success.push(p.name);
        } catch (e) {
            console.log(chalk.red(` Failed to build ${p.name}`));
            results.fail.push(p.name);
        }
    }

    console.log(chalk.bold.underline('\n Build Results:'));
    if (results.success.length > 0) console.log(chalk.green(` Success: `) + results.success.join(', '));
    if (results.fail.length > 0) console.log(chalk.red(` Failed: `) + results.fail.join(', '));

    await inquirer.prompt([{ type: 'input', name: 'enter', message: 'Press Enter to continue...' }]);
}

async function actionBackup(projects: Project[], profileName: string, archivePath: string, ignoredPaths: string[]) {
    const selected = await selectProjects(projects, 'Backup', profileName);
    if (selected.length === 0) return;

    const spinner = ora('Backing up...').start();
    const archiveDir = archivePath;
    const ignores = ignoredPaths;

    for (const p of selected) {
        spinner.text = `Archiving ${p.name}...`;
        try {
            await archiver.freeze(p, archiveDir, ignores);
        } catch (e: any) {
            spinner.fail(`Failed to backup ${p.name}: ${e.message}`);
        }
    }
    spinner.succeed(`Backup completed at: ${archiveDir}`);
    await new Promise(r => setTimeout(r, 2000));
}

async function runListProfiles() {
    const profiles = configManager.listProfiles();
    console.log(chalk.blue('\nSaved Profiles:'));
    if (profiles.length === 0) {
        console.log(chalk.gray('  - No profiles found.'));
    } else {
        profiles.forEach(p => {
            console.log(`  ${chalk.blue('')} ${p}`);
        });
    }
    console.log('');
}

async function runShowProfile(name: string) {
    try {
        const config = configManager.getProfile(name);
        console.log(chalk.blue(`\nProfile: ${chalk.bold(config.profileName)}`));
        console.log(chalk.gray('  ' + '-'.repeat(20)));
        console.log(chalk.white(`  Scan Paths:    `) + chalk.cyan(config.scanPaths.join(', ')));
        console.log(chalk.white(`  Ignored Paths: `) + chalk.cyan(config.ignoredPaths.length > 0 ? config.ignoredPaths.join(', ') : 'None'));
        console.log(chalk.white(`  Archive Path:  `) + chalk.cyan(config.archivePath));
        console.log('');
    } catch (e: any) {
        console.error(chalk.red(`Error: ${e.message}`));
    }
}

async function runCreateProfile(name: string, options: { paths: string, ignore?: string, out?: string }) {
    const scanPaths = options.paths.split(',').map(p => path.resolve(p.trim()));
    const ignoredPaths = options.ignore ? options.ignore.split(',').map(i => i.trim()) : [];
    const archivePath = options.out ? path.resolve(options.out) : path.join(os.homedir(), 'Cryo_Archives');

    const config: CryoConfig = {
        profileName: name,
        scanPaths,
        ignoredPaths,
        archivePath
    };

    configManager.saveProfile(name, config);
}

async function runDeleteProfile(name: string) {
    const { confirm } = await inquirer.prompt([{
        type: 'confirm',
        name: 'confirm',
        message: `Are you sure you want to delete profile "${name}"?`,
        default: false
    }]);

    if (!confirm) {
        console.log(chalk.yellow('Cancelled.'));
        return;
    }

    if (configManager.deleteProfile(name)) {
        console.log(chalk.green(`Profile "${name}" deleted.`));
    } else {
        console.log(chalk.red(`Profile "${name}" not found.`));
    }
}

// ============================================================
// PROFILE MANAGEMENT MENU
// ============================================================

async function menuProfileOperations() {
    while (true) {
        showHeader('Profile Settings');

        const { op } = await inquirer.prompt([{
            type: 'list',
            name: 'op',
            message: 'Main Menu > Profile Settings',
            choices: [
                { name: ' List & View Profiles', value: 'list' },
                { name: ' Create New Profile', value: 'create' },
                { name: ' Delete Profile', value: 'delete' },
                new inquirer.Separator(),
                { name: ' Back to Main Menu', value: 'back' }
            ],
            pageSize: 20
        }]);

        if (op === 'back') break;
        if (op === 'list') {
            const profiles = configManager.listProfiles();
            const { viewTarget } = await inquirer.prompt([{
                type: 'list',
                name: 'viewTarget',
                message: 'Select a profile to view details:',
                choices: [
                    { name: ' Back', value: 'back' },
                    new inquirer.Separator(),
                    ...profiles,
                    new inquirer.Separator(),
                    { name: ' Back', value: 'back' }
                ],
                pageSize: 20
            }]);
            if (viewTarget !== 'back') {
                const config = configManager.getProfile(viewTarget);
                console.log(chalk.bold.cyan(`\n Profile Details: [${viewTarget}]`));
                console.log(chalk.gray('--------------------------------------------------'));
                console.log(JSON.stringify(config, null, 2));
                console.log(chalk.gray('--------------------------------------------------'));
                await inquirer.prompt([{ type: 'input', name: 'wait', message: 'Press Enter to continue...' }]);
            }
        }
        if (op === 'create') {
            const answers = await inquirer.prompt([
                { type: 'input', name: 'name', message: 'Profile Name:', validate: i => i.length > 0 || 'Required' },
                { type: 'input', name: 'path', message: 'Scan Path (Full Path):', default: process.cwd(), validate: i => fs.existsSync(i) || 'Folder not found.' },
                { type: 'input', name: 'ignores', message: 'Ignore patterns for backup:', default: '' }
            ]);
            const ignoreList = answers.ignores.split(',').map((item: string) => item.trim()).filter((item: string) => item.length > 0);
            const newConfig: CryoConfig = { profileName: answers.name, scanPaths: [answers.path], ignoredPaths: ignoreList, archivePath: path.join(os.homedir(), 'Cryo_Archives') };
            configManager.saveProfile(answers.name, newConfig);
            console.log(chalk.green('Profile created successfully.'));
            await new Promise(r => setTimeout(r, 1000));
        }
        if (op === 'delete') {
            const profiles = configManager.listProfiles();
            const { target } = await inquirer.prompt([{
                type: 'list',
                name: 'target',
                message: 'Select profile to delete:',
                choices: [
                    { name: ' Back', value: 'back' },
                    new inquirer.Separator(),
                    ...profiles,
                    new inquirer.Separator(),
                    { name: ' Back', value: 'back' }
                ],
                pageSize: 20
            }]);

            if (target === 'back') {
                // Do nothing, loop back
            } else if (target === 'default') {
                console.log(chalk.red('Default profile cannot be deleted!'));
                await new Promise(r => setTimeout(r, 1500));
            } else {
                const pPath = path.join(os.homedir(), '.cryo', 'profiles', `${target}.json`);
                await fs.remove(pPath);
                console.log(chalk.green('Profile deleted.'));
                await new Promise(r => setTimeout(r, 1000));
            }
        }
    }
}

// ============================================================
// MAIN INTERACTIVE LOOP
// ============================================================

async function interactiveMain() {
    while (true) {
        console.clear();
        showLogo();

        const { mainMenuAction } = await inquirer.prompt([{
            type: 'list',
            name: 'mainMenuAction',
            message: 'Main Menu',
            choices: [
                { name: ' List Projects', value: 'list' },
                { name: ' Clean Projects', value: 'clean' },
                { name: ' Build Projects', value: 'build' },
                { name: ' Backup Projects', value: 'backup' },
                { name: ' Profile Settings', value: 'profiles' },
                new inquirer.Separator(),
                { name: ' Exit', value: 'exit' }
            ]
        }]);

        if (mainMenuAction === 'exit' || mainMenuAction === 'back') {
            console.log(chalk.gray('Goodbye! '));
            process.exit(0);
        }

        if (mainMenuAction === 'profiles') {
            await menuProfileOperations();
            continue;
        }

        const labels: Record<string, string> = {
            'list': 'List Projects',
            'clean': 'Clean Projects',
            'build': 'Build Projects',
            'backup': 'Backup Projects'
        };

        const data = await prepareAndScan(labels[mainMenuAction]);
        if (!data) continue;

        const { projects, config } = data;

        switch (mainMenuAction) {
            case 'list': await actionList(projects, config); break;
            case 'clean': await actionClean(projects, config.profileName); break;
            case 'build': await actionBuild(projects, config.profileName); break;
            case 'backup': await actionBackup(projects, config.profileName, config.archivePath, config.ignoredPaths); break;
        }
    }
}

// ============================================================
// COMMANDER CONFIGURATION
// ============================================================

const program = new Command();

program
    .name('cryo')
    .description('Smart project cleaner and archiver')
    .version('1.0.0');

// Default Action (Interactive Mode)
program
    .action(() => {
        interactiveMain();
    });

// CLI Commands
const profileCmd = program.command('profiles')
    .description('Manage saved profiles');

profileCmd.command('list')
    .description('List all saved profiles')
    .action(async () => {
        await runListProfiles();
    });

profileCmd.command('show <name>')
    .description('Show profile details')
    .action(async (name) => {
        await runShowProfile(name);
    });

profileCmd.command('create <name>')
    .description('Create a new profile')
    .requiredOption('-p, --paths <paths>', 'Comma-separated scan paths')
    .option('-i, --ignore <patterns>', 'Comma-separated ignore patterns')
    .option('-o, --out <path>', 'Custom archive path')
    .action(async (name, options) => {
        await runCreateProfile(name, options);
    });

profileCmd.command('delete <name>')
    .description('Delete a profile')
    .action(async (name) => {
        await runDeleteProfile(name);
    });

program.command('scan')
    .argument('<target>', 'Profile name or File path')
    .description('Scan and list projects in target')
    .action(async (target) => {
        try {
            await runScan(target);
        } catch (e: any) {
            console.error(chalk.red(e.message));
            process.exit(1);
        }
    });

program.command('clean')
    .argument('<target>', 'Profile name or File path')
    .option('-f, --force', 'Skip confirmation', false)
    .option('-d, --dry-run', 'Simulation mode (no deletion)', false)
    .description('Clean projects in target')
    .action(async (target, options) => {
        try {
            await runClean(target, options);
        } catch (e: any) {
            console.error(chalk.red(e.message));
            process.exit(1);
        }
    });

program.command('build')
    .argument('<target>', 'Profile name or File path')
    .description('Build projects in target')
    .action(async (target) => {
        try {
            await runBuild(target);
        } catch (e: any) {
            console.error(chalk.red(e.message));
            process.exit(1);
        }
    });

program.command('backup')
    .argument('<target>', 'Profile name or File path')
    .option('-o, --out <path>', 'Output directory for archives')
    .description('Backup projects in target')
    .action(async (target, options) => {
        try {
            await runBackup(target, options);
        } catch (e: any) {
            console.error(chalk.red(e.message));
            process.exit(1);
        }
    });

program.parse(process.argv);