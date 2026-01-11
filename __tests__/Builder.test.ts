import { Builder } from '../src/core/Builder';
import { Project } from '../src/types';
import fs from 'fs-extra';
import { spawn } from 'child_process';

jest.mock('fs-extra');
jest.mock('child_process');

describe('Builder', () => {
    let builder: Builder;
    const mockProject: Project = {
        name: 'test-project',
        path: '/test/project',
        type: 'nodejs',
        lastModified: new Date(),
        buildInfo: { exists: false }
    };

    beforeEach(() => {
        builder = new Builder();
        jest.clearAllMocks();
    });

    test('build should execute npm install and build for nodejs', async () => {
        (fs.existsSync as jest.Mock).mockReturnValue(false); // No lock files
        const mockSpawn = spawn as any;
        const mockChild = {
            on: jest.fn((event, cb) => {
                if (event === 'close') cb(0);
            }),
            stderr: { on: jest.fn() },
            stdout: { on: jest.fn() }
        };
        mockSpawn.mockReturnValue(mockChild);

        await builder.build(mockProject);

        expect(spawn).toHaveBeenCalledWith('npm', ['install'], expect.anything());
        expect(spawn).toHaveBeenCalledWith('npm', ['run', 'build'], expect.anything());
    });

    test('build should fail if command exits with non-zero code', async () => {
        const mockSpawn = spawn as any;
        const mockChild = {
            on: jest.fn((event, cb) => {
                if (event === 'close') cb(1);
            })
        };
        mockSpawn.mockReturnValue(mockChild);

        await expect(builder.build(mockProject)).rejects.toThrow();
    });

    test('build should use correct commands for other languages', async () => {
        const types = [
            { type: 'rust', check: 'cargo', args: ['build'] },
            { type: 'dotnet', check: 'dotnet', args: ['build'] },
            { type: 'php', check: 'composer', args: ['install'] },
        ];

        for (const t of types) {
            const proj = { ...mockProject, type: t.type as any };
            const mockSpawn = spawn as any;
            mockSpawn.mockReturnValue({ on: (e: any, cb: any) => e === 'close' && cb(0) });

            await builder.build(proj);

            expect(spawn).toHaveBeenCalledWith(
                expect.stringMatching(new RegExp(t.check)),
                expect.arrayContaining(t.args),
                expect.anything()
            );
        }
    });

    test('build should handle Python pip/pipenv', async () => {
        // requirements.txt
        (fs.existsSync as jest.Mock).mockImplementation((p) => p.endsWith('requirements.txt'));
        const pipProj = { ...mockProject, type: 'python' as const };

        await builder.build(pipProj);
        expect(spawn).toHaveBeenCalledWith('pip', expect.arrayContaining(['install']), expect.anything());

        // Pipfile
        (fs.existsSync as jest.Mock).mockImplementation((p) => p.endsWith('Pipfile'));
        await builder.build(pipProj);
        expect(spawn).toHaveBeenCalledWith('pipenv', expect.arrayContaining(['install']), expect.anything());
    });

    test('build should handle java-gradle on non-windows (chmod)', async () => {
        Object.defineProperty(process, 'platform', { value: 'linux' });
        const gradleProj = { ...mockProject, type: 'java-gradle' as const };
        (fs.pathExists as jest.Mock).mockResolvedValue(true);
        (fs.chmod as unknown as jest.Mock).mockResolvedValue(undefined);

        await builder.build(gradleProj);

        expect(fs.chmod).toHaveBeenCalled();
        expect(spawn).toHaveBeenCalledWith('./gradlew', expect.arrayContaining(['build']), expect.anything());
    });

    test('build should fallback gracefully for unknown types', async () => {
        const unknownProj = { ...mockProject, type: 'unknown' as any };
        await builder.build(unknownProj);
        expect(spawn).not.toHaveBeenCalled();
    });

    test('build should handle maven projects', async () => {
        const mavenProject = { ...mockProject, type: 'java-maven' as const };
        const mockSpawn = spawn as any;
        // Reset mock to return success for this test
        const mockChild = {
            on: jest.fn((event, cb) => {
                if (event === 'close') cb(0);
            }),
            stderr: { on: jest.fn() },
            stdout: { on: jest.fn() }
        };
        mockSpawn.mockReturnValue(mockChild);

        await builder.build(mavenProject);

        expect(spawn).toHaveBeenCalledWith('mvn', expect.arrayContaining(['clean', 'install']), expect.anything());
    });
});
