import { Scanner } from '../src/core/Scanner';
import fs from 'fs-extra';
// Mock fast-glob
jest.mock('fast-glob', () => {
    return jest.fn().mockImplementation((patterns, options) => {
        // Return dummy file paths based on patterns/context
        // Valid scenarios
        if (options.cwd.includes('valid-project')) {
            return Promise.resolve([
                '/valid-project/package.json',
                '/valid-project/src/index.ts' // Mocking source file for date check
            ]);
        }
        return Promise.resolve([]);
    });
});

import fg from 'fast-glob';

// Mock fs-extra
jest.mock('fs-extra');

describe('Scanner', () => {
    let scanner: Scanner;

    beforeEach(() => {
        scanner = new Scanner();
        jest.clearAllMocks();
    });

    test('should identify nodejs project', async () => {
        // Setup mocks
        (fg as unknown as jest.Mock).mockResolvedValueOnce(['/projects/my-node-app/package.json']);
        (fs.stat as unknown as jest.Mock).mockResolvedValue({
            mtime: new Date('2024-01-01'),
            isDirectory: () => false
        });
        (fs.pathExists as jest.Mock).mockResolvedValue(true);

        const projects = await scanner.scan(['/projects']);

        expect(projects).toHaveLength(1);
        expect(projects[0].type).toBe('nodejs');
        expect(projects[0].name).toBe('my-node-app');
    });

    test('should return empty list if no projects found', async () => {
        (fg as unknown as jest.Mock).mockResolvedValueOnce([]);

        const projects = await scanner.scan(['/empty-dir']);

        expect(projects).toHaveLength(0);
    });

    test('should respect custom ignore patterns', async () => {
        // Mocking that 'ignored-folder' is skipped is tricky with fast-glob mock.
        // We verify that scanner passes correct ignore array to fast-glob.
        (fg as unknown as jest.Mock).mockResolvedValue([]);

        await scanner.scan(['/input'], ['custom-ignore']);

        expect(fg).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({
                ignore: expect.arrayContaining(['custom-ignore', '**/node_modules/**'])
            })
        );
    });

    test('should handle various project types', async () => {
        (fg as unknown as jest.Mock).mockResolvedValue([
            '/p1/pom.xml',
            '/p2/build.gradle',
            '/p3/Cargo.toml',
            '/p4/composer.json'
        ]);
        (fs.stat as unknown as jest.Mock).mockResolvedValue({
            mtime: new Date(),
            isDirectory: () => false
        });
        (fs.pathExists as jest.Mock).mockResolvedValue(true);

        const projects = await scanner.scan(['/root']);

        const types = projects.map(p => p.type);
        expect(types).toContain('java-maven');
        expect(types).toContain('java-gradle');
        expect(types).toContain('rust');
        expect(types).toContain('php');
    });
});
