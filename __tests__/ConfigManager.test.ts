import { ConfigManager } from '../src/core/ConfigManager';
import fs from 'fs-extra';
import { spawn } from 'child_process';
import path from 'path';

jest.mock('fs-extra');
jest.mock('child_process');

describe('ConfigManager', () => {
    let configManager: ConfigManager;

    beforeEach(() => {
        configManager = new ConfigManager();
        jest.clearAllMocks();
    });

    test('getProfile should return existing profile', () => {
        (fs.existsSync as jest.Mock).mockReturnValue(true);
        (fs.readJsonSync as jest.Mock).mockReturnValue({ profileName: 'test' });

        const profile = configManager.getProfile('test');

        expect(profile.profileName).toBe('test');
    });

    test('getProfile should create default profile if not found', () => {
        (fs.existsSync as jest.Mock).mockReturnValue(false);
        (fs.writeJsonSync as jest.Mock).mockImplementation(() => { });

        const profile = configManager.getProfile('default');

        expect(profile.profileName).toBe('Default');
        expect(fs.writeJsonSync).toHaveBeenCalled();
    });

    test('saveProfile should write config to disk', () => {
        configManager.saveProfile('New Profile', { profileName: 'New Profile' } as any);

        expect(fs.writeJsonSync).toHaveBeenCalledWith(
            expect.stringContaining('new-profile.json'),
            expect.anything(),
            expect.anything()
        );
    });

    test('saveProfile should handle errors gracefully', () => {
        (fs.writeJsonSync as jest.Mock).mockImplementation(() => { throw new Error('Write error'); });

        // Should not throw, but log error
        configManager.saveProfile('fail', {} as any);

        expect(fs.writeJsonSync).toHaveBeenCalled();
    });

    test('getProfile should exit on read error', () => {
        (fs.existsSync as jest.Mock).mockReturnValue(true);
        // Ensure readJsonSync throws
        (fs.readJsonSync as jest.Mock).mockImplementation(() => { throw new Error('Read error'); });

        // Mock process.exit to do nothing properly
        const mockExit = jest.spyOn(process, 'exit').mockImplementation((code) => {
            return undefined as never;
        });

        const result = configManager.getProfile('corrupt');

        expect(mockExit).toHaveBeenCalledWith(1);
        expect(result).toBeUndefined(); // Since it returns void implicitly if exit is mocked

        mockExit.mockRestore();
    });
});
