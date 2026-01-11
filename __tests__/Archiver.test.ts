import { Archiver } from '../src/core/Archiver';
import { Project } from '../src/types';
import fs from 'fs-extra';
import archiver from 'archiver';

jest.mock('fs-extra');
jest.mock('archiver');

describe('Archiver', () => {
    let archiverInstance: Archiver;
    const mockProject: Project = {
        name: 'test-project',
        path: '/test/project',
        type: 'nodejs',
        lastModified: new Date(),
        buildInfo: { exists: true }
    };

    beforeEach(() => {
        archiverInstance = new Archiver();
        jest.clearAllMocks();
    });

    test('freeze should create a tar.gz archive', async () => {
        const mockOutput = {
            on: jest.fn((event, cb) => {
                if (event === 'close') cb();
            })
        };
        (fs.createWriteStream as jest.Mock).mockReturnValue(mockOutput);

        const mockArchive = {
            on: jest.fn(),
            pipe: jest.fn(),
            glob: jest.fn(),
            finalize: jest.fn()
        };
        (archiver as unknown as jest.Mock).mockReturnValue(mockArchive);

        await archiverInstance.freeze(mockProject, '/archives');

        expect(fs.ensureDir).toHaveBeenCalledWith('/archives');
        expect(archiver).toHaveBeenCalledWith('tar', expect.objectContaining({ gzip: true }));
        expect(mockArchive.finalize).toHaveBeenCalled();
    });

    test('freeze should reject on archive error', async () => {
        const mockOutput = { on: jest.fn() };
        (fs.createWriteStream as jest.Mock).mockReturnValue(mockOutput);

        const mockArchive = {
            on: jest.fn((event, cb) => {
                if (event === 'error') cb(new Error('Archive failed'));
            }),
            pipe: jest.fn(),
            glob: jest.fn(),
            finalize: jest.fn()
        };
        (archiver as unknown as jest.Mock).mockReturnValue(mockArchive);

        await expect(archiverInstance.freeze(mockProject, '/archives')).rejects.toThrow('Archive failed');
    });

    test('freeze should reject on write stream error', async () => {
        const mockOutput = {
            on: jest.fn((event, cb) => {
                if (event === 'error') cb(new Error('Write failed'));
            })
        };
        (fs.createWriteStream as jest.Mock).mockReturnValue(mockOutput);
        (archiver as unknown as jest.Mock).mockReturnValue({
            on: jest.fn(), pipe: jest.fn(), glob: jest.fn(), finalize: jest.fn()
        });

        await expect(archiverInstance.freeze(mockProject, '/archives')).rejects.toThrow('Write failed');
    });

    test('freeze should use custom ignore patterns', async () => {
        const mockArchive = {
            on: jest.fn(), pipe: jest.fn(), glob: jest.fn(), finalize: jest.fn()
        };
        (archiver as unknown as jest.Mock).mockReturnValue(mockArchive);
        (fs.createWriteStream as jest.Mock).mockReturnValue({ on: jest.fn((e, cb) => e === 'close' && cb()) });

        await archiverInstance.freeze(mockProject, '/archives', ['custom-ignore']);

        expect(mockArchive.glob).toHaveBeenCalledWith(
            '**/*',
            expect.objectContaining({ ignore: expect.arrayContaining(['custom-ignore']) })
        );
    });
});
