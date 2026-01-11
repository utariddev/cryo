import { Cleaner } from '../src/core/Cleaner';
import { Project } from '../src/types';
import fs from 'fs-extra';
import path from 'path';
import { exec } from 'child_process';

jest.mock('fs-extra');
jest.mock('child_process');

describe('Cleaner', () => {
    let cleaner: Cleaner;
    const mockProject: Project = {
        name: 'test-project',
        path: '/test/project',
        type: 'nodejs',
        lastModified: new Date(),
        buildInfo: { exists: true }
    };

    beforeEach(() => {
        cleaner = new Cleaner();
        jest.clearAllMocks();
    });

    test('calculateSize should return correct size using du (Linux/Mac)', async () => {
        // Mock os platform to linux
        Object.defineProperty(process, 'platform', {
            value: 'linux'
        });

        const mockExec = exec as unknown as jest.Mock;
        mockExec.mockImplementation((cmd, cb) => cb(null, { stdout: '10240\t/test/project/node_modules' }));

        (fs.existsSync as jest.Mock).mockImplementation((p) => p.includes('node_modules'));

        const size = await cleaner.calculateSize(mockProject);

        // 10240 KB -> 10 MB
        expect(size).toBe(10.00);
    });

    test('calculateSize should use recursive fallback when du fails', async () => {
        // Mock os platform to linux but exec fails
        Object.defineProperty(process, 'platform', { value: 'linux' });

        const mockExec = exec as unknown as jest.Mock;
        mockExec.mockImplementation((cmd, cb) => cb(new Error('du failed')));

        // Setup recursive mocks
        (fs.readdir as unknown as jest.Mock).mockResolvedValue(['file.txt', 'subdir']);
        (fs.stat as unknown as jest.Mock).mockImplementation(async (p: string) => {
            if (p.endsWith('subdir')) {
                return { isDirectory: () => true, size: 0 };
            }
            return { isDirectory: () => false, size: 1024 * 1024 }; // 1MB
        });

        // Mocking recursive sub-calls requires careful setup or letting it run.
        // Since we mock fs.readdir, the recursive call will call fs.readdir again.
        // We can make the second call return empty to stop recursion.
        (fs.readdir as unknown as jest.Mock).mockResolvedValueOnce(['file.txt', 'subdir'])
            .mockResolvedValueOnce([]); // for subdir

        const size = await cleaner.calculateSize(mockProject);
        expect(size).toBeGreaterThan(0);
    });

    test('calculateSize should use recursive fallback on Windows', async () => {
        Object.defineProperty(process, 'platform', { value: 'win32' });

        // Recursive mocks
        (fs.readdir as unknown as jest.Mock).mockResolvedValue(['file.txt']);
        (fs.stat as unknown as jest.Mock).mockResolvedValue({ isDirectory: () => false, size: 2048 * 1024 }); // 2MB

        const size = await cleaner.calculateSize(mockProject);
        expect(size).toBe(2.00);
    });

    test('getFolderSizeRecursive should handle errors gracefully', async () => {
        Object.defineProperty(process, 'platform', { value: 'win32' });
        (fs.readdir as unknown as jest.Mock).mockRejectedValue(new Error('Permission denied'));

        const size = await cleaner.calculateSize(mockProject);
        expect(size).toBe(0);
    });

    test('clean should return false for unsupported project type', async () => {
        const weirdProject = { ...mockProject, type: 'unknown' as any };
        const result = await cleaner.clean(weirdProject);
        expect(result).toBe(false);
    });

    test('clean should remove folders when dryRun is false', async () => {
        (fs.existsSync as jest.Mock).mockReturnValue(true);
        (fs.remove as jest.Mock).mockResolvedValue(undefined);

        const result = await cleaner.clean(mockProject, { dryRun: false });

        expect(result).toBe(true);
        expect(fs.remove).toHaveBeenCalled();
    });

    test('clean should NOT remove folders when dryRun is true', async () => {
        (fs.existsSync as jest.Mock).mockReturnValue(true);
        (fs.remove as jest.Mock).mockResolvedValue(undefined);

        // Dry run should calculate size but not remove
        const result = await cleaner.clean(mockProject, { dryRun: true });

        expect(result).toBe(true);
        expect(fs.remove).not.toHaveBeenCalled();
    });

    test('clean should handle errors and return false', async () => {
        (fs.existsSync as jest.Mock).mockReturnValue(true);
        (fs.remove as jest.Mock).mockRejectedValue(new Error('Delete failed'));

        const result = await cleaner.clean(mockProject);
        expect(result).toBe(false);
    });
});
