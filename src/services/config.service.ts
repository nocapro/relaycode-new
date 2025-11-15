import { z } from 'zod';
import * as path from 'path';
import { promises as fs } from 'fs';
import type { Config } from '../types/config.types';
import { ConfigSchema } from '../types/config.types';
import { LoggerService } from './logger.service';

const CONFIG_FILE_NAMES = ['relay.config.json', '.relayrc.json', 'relay.json'];
const CONFIG_FILE_NAME_JSON = 'relay.config.json';

const isEnoentError = (error: unknown): error is Error & { code: string } => {
  return (error as Error & { code: string }).code === 'ENOENT';
};

export const findConfigPath = async (cwd: string = process.cwd()): Promise<string | null> => {
  for (const fileName of CONFIG_FILE_NAMES) {
    const configPath = path.join(cwd, fileName);
    try {
      await fs.access(configPath);
      return configPath;
    } catch (error) {
      if (!isEnoentError(error)) {
        // ignore other errors for now to keep searching
      }
    }
  }
  return null;
};

export const loadConfig = async (cwd: string = process.cwd()): Promise<Config | null> => {
  const configPath = await findConfigPath(cwd);
  if (!configPath) {
    return null;
  }
  try {
    const stats = await fs.stat(configPath);
    if (stats.isDirectory()) {
      return null; // Path is a directory, not a file
    }
    const fileContent = await fs.readFile(configPath, 'utf-8');
    const configJson = JSON.parse(fileContent);
    return ConfigSchema.parse(configJson);
  } catch (error) {
    if (isEnoentError(error)) {
      return null;
    }
    if (error instanceof z.ZodError) {
      LoggerService.error(`Invalid configuration in ${path.basename(configPath)}: ${error.message}`);
      throw new Error(`Invalid configuration in ${path.basename(configPath)}: ${error.message}`);
    }
    throw error;
  }
};

export const getProjectId = async (cwd: string = process.cwd()): Promise<string> => {
    try {
      const pkgJsonPath = path.join(cwd, 'package.json');
      const stats = await fs.stat(pkgJsonPath);
      if (stats.isDirectory()) {
        throw new Error('Path is a directory, not a file');
      }
      const fileContent = await fs.readFile(pkgJsonPath, 'utf-8');
      const pkgJson = JSON.parse(fileContent);
      if (pkgJson.name && typeof pkgJson.name === 'string') {
        return pkgJson.name;
      }
    } catch (e) {
      // Ignore if package.json doesn't exist or is invalid
    }
    return path.basename(cwd);
};

/**
 * Provides a default configuration object, deriving the projectId from the environment.
 * This is useful for initialization or as a fallback.
 * @param cwd The current working directory.
 * @returns A promise that resolves to a default Config object.
 */
export const getDefaultConfig = async (cwd: string = process.cwd()): Promise<Config> => {
    const projectId = await getProjectId(cwd);
    // Use parse to apply defaults from the schema
    return ConfigSchema.parse({ projectId });
};

export const createConfig = async (projectId: string, cwd: string = process.cwd()): Promise<Config> => {

  const defaultConfig = ConfigSchema.parse({ projectId });

  const configContent = {
    $schema: 'https://relay.noca.pro/schema.json',
    ...defaultConfig,
  };

  const configPath = path.join(cwd, CONFIG_FILE_NAME_JSON);
  await fs.writeFile(configPath, JSON.stringify(configContent, null, 2));

  return configContent as Config;
};

export const ConfigService = {
  findConfigPath,
  loadConfig,
  getDefaultConfig,
  getProjectId,
  createConfig,
};