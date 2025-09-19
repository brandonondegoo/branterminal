#!/usr/bin/env node

import * as esbuild from 'esbuild';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

// Get the directory name in ESM
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// Create dist directory if it doesn't exist
const distDir = path.join(rootDir, 'dist');
if (!fs.existsSync(distDir)) {
  fs.mkdirSync(distDir, { recursive: true });
  console.log('Created dist directory');
}

// Check if we're in watch mode
const isWatchMode = process.argv.includes('--watch');

// Define entry points and their formats
const entryPoints = [
  { input: 'src/background.ts', output: 'dist/background.js', format: 'esm' },
  { input: 'src/content/index.ts', output: 'dist/content.js', format: 'iife' },
  { input: 'src/popup/popup.ts', output: 'dist/popup.js', format: 'iife' },
  { input: 'src/options/options.ts', output: 'dist/options.js', format: 'iife' }
];

// Define static files to copy
const staticFiles = [
  { src: 'public/popup.html', dest: 'dist/popup.html' },
  { src: 'public/options.html', dest: 'dist/options.html' },
  { src: 'manifest.json', dest: 'dist/manifest.json' }
];

// Copy a file with error handling
async function copyFile(src, dest) {
  const srcPath = path.join(rootDir, src);
  const destPath = path.join(rootDir, dest);
  
  try {
    if (fs.existsSync(srcPath)) {
      await fs.promises.copyFile(srcPath, destPath);
      console.log(`Copied ${src} to ${dest}`);
    } else {
      console.warn(`Warning: ${src} does not exist, skipping copy`);
    }
  } catch (error) {
    console.error(`Error copying ${src} to ${dest}:`, error);
  }
}

// Copy all static files
async function copyStaticFiles() {
  for (const file of staticFiles) {
    await copyFile(file.src, file.dest);
  }
}

// Build function for esbuild
async function build() {
  try {
    // Build each entry point
    for (const entry of entryPoints) {
      const buildOptions = {
        entryPoints: [path.join(rootDir, entry.input)],
        outfile: path.join(rootDir, entry.output),
        bundle: true,
        format: entry.format,
        platform: 'browser',
        target: 'es2022',
        sourcemap: true,
        minify: false,
        define: {
          'process.env.NODE_ENV': '"development"'
        }
      };

      if (isWatchMode) {
        const context = await esbuild.context(buildOptions);
        await context.watch();
        console.log(`Watching ${entry.input}...`);
      } else {
        await esbuild.build(buildOptions);
        console.log(`Built ${entry.input} -> ${entry.output}`);
      }
    }

    // Copy static files
    await copyStaticFiles();

    if (isWatchMode) {
      console.log('Watching for changes... (Press Ctrl+C to stop)');
      // Set up a watcher for static files
      fs.watch(path.join(rootDir, 'public'), { recursive: true }, () => {
        copyStaticFiles();
      });
      // Watch manifest.json
      fs.watchFile(path.join(rootDir, 'manifest.json'), () => {
        copyFile('manifest.json', 'dist/manifest.json');
      });
    } else {
      console.log('Build completed successfully!');
    }
  } catch (error) {
    console.error('Build failed:', error);
    process.exit(1);
  }
}

// Run the build
build();
