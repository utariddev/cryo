// src/types.ts

export type ProjectType =
    | 'nodejs'
    | 'flutter'
    | 'java-maven'
    | 'java-gradle'
    | 'python'
    | 'rust'
    | 'dotnet'
    | 'php'
    | 'swift'
    | 'unknown';

export interface Project {
    path: string;
    name: string;
    type: ProjectType;
    lastModified: Date;
    buildInfo?: {
        exists: boolean;
        path?: string;
        lastBuilt?: Date;
    };
}

export interface CryoConfig {
    profileName: string;
    scanPaths: string[];
    ignoredPaths: string[];
    archivePath: string;
}