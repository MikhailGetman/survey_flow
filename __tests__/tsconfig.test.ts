import { readFileSync } from 'fs';
import { join } from 'path';

const tsconfig = JSON.parse(
  readFileSync(join(__dirname, '..', '..', 'tsconfig.json'), 'utf-8')
);
const { compilerOptions, include, exclude } = tsconfig;

describe('backend/tsconfig.json', () => {
  describe('compilerOptions — базовое', () => {
    it('target = ES2020', () => {
      expect(compilerOptions.target).toBe('ES2020');
    });

    it('module = commonjs', () => {
      expect(compilerOptions.module).toBe('commonjs');
    });

    it('lib содержит ES2020', () => {
      expect(compilerOptions.lib).toContain('ES2020');
    });

    it('outDir = ./dist', () => {
      expect(compilerOptions.outDir).toBe('./dist');
    });

    it('rootDir = ./src', () => {
      expect(compilerOptions.rootDir).toBe('./src');
    });
  });

  describe('строгость', () => {
    it('strict включён', () => {
      expect(compilerOptions.strict).toBe(true);
    });

    it('skipLibCheck включён', () => {
      expect(compilerOptions.skipLibCheck).toBe(true);
    });

    it('forceConsistentCasingInFileNames включён', () => {
      expect(compilerOptions.forceConsistentCasingInFileNames).toBe(true);
    });
  });

  describe('совместимость с зависимостями', () => {
    it('esModuleInterop включён', () => {
      expect(compilerOptions.esModuleInterop).toBe(true);
    });

    it('allowSyntheticDefaultImports включён', () => {
      expect(compilerOptions.allowSyntheticDefaultImports).toBe(true);
    });

    it('resolveJsonModule включён', () => {
      expect(compilerOptions.resolveJsonModule).toBe(true);
    });

    it('moduleResolution = node', () => {
      expect(compilerOptions.moduleResolution).toBe('node');
    });
  });

  describe('исходники и сборка', () => {
    it('sourceMap включён', () => {
      expect(compilerOptions.sourceMap).toBe(true);
    });

    it('declaration включён', () => {
      expect(compilerOptions.declaration).toBe(true);
    });

    it('declarationMap включён', () => {
      expect(compilerOptions.declarationMap).toBe(true);
    });

    it('include покрывает src/**/*', () => {
      expect(include).toContain('src/**/*');
    });

    it('exclude содержит node_modules и dist', () => {
      expect(exclude).toEqual(
        expect.arrayContaining(['node_modules', 'dist'])
      );
    });

    it('baseUrl = ./src', () => {
      expect(compilerOptions.baseUrl).toBe('./src');
    });

    it('paths @/* указывает в ./*', () => {
      expect(compilerOptions.paths).toEqual({ '@/*': ['./*'] });
    });
  });

  describe('консистентность с package.json', () => {
    it('outDir tsconfig совпадает с каталогом main из package.json', () => {
      const pkg = JSON.parse(
        readFileSync(join(__dirname, '..', '..', 'package.json'), 'utf-8')
      );
      expect(pkg.main.startsWith(compilerOptions.outDir.replace('./', ''))).toBe(
        true
      );
    });
  });
});