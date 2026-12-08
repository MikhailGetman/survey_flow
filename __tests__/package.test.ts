import pkg from '../../package.json';

describe('backend/package.json', () => {
  describe('метаданные', () => {
    it('name = survey-backend', () => {
      expect(pkg.name).toBe('survey-backend');
    });

    it('version соответствует semver', () => {
      expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);
    });

    it('main указывает на dist/app.js', () => {
      expect(pkg.main).toBe('dist/app.js');
    });
  });

  describe('scripts', () => {
    it('есть dev-скрипт через ts-node-dev', () => {
      expect(pkg.scripts.dev).toContain('ts-node-dev');
      expect(pkg.scripts.dev).toContain('src/app.ts');
    });

    it('build = tsc', () => {
      expect(pkg.scripts.build).toBe('tsc');
    });

    it('start запускает dist/app.js', () => {
      expect(pkg.scripts.start).toBe('node dist/app.js');
    });

    it('main совпадает с файлом из start', () => {
      expect(pkg.scripts.start).toContain(pkg.main);
    });
  });

  describe('dependencies', () => {
    const required = [
      'bcrypt',
      'chart.js',
      'chartjs-node-canvas',
      'cors',
      'dotenv',
      'express',
      'json2csv',
      'jsonwebtoken',
      'mariadb',
      'nodemailer',
      'pdfkit',
      'socket.io',
      'uuid',
    ];

    it.each(required)('содержит зависимость %s', (dep) => {
      expect(pkg.dependencies).toHaveProperty(dep);
    });

    it('все версии — валидный semver-диапазон', () => {
      const re = /^[\^~]?\d+\.\d+\.\d+(-[\w.]+)?$/;
      for (const [name, ver] of Object.entries(pkg.dependencies)) {
        expect(`${name}@${ver}`).toMatch(new RegExp(`^${name}@`));
        expect(ver).toMatch(re);
      }
    });

    it('express — 4.x (не 5.x)', () => {
      expect(pkg.dependencies.express).toMatch(/^\^?4\./);
    });

    it('bcrypt — версия 5.x', () => {
      expect(pkg.dependencies.bcrypt).toMatch(/^\^?5\./);
    });
  });

  describe('devDependencies', () => {
    const required = [
      '@types/bcrypt',
      '@types/cors',
      '@types/express',
      '@types/jsonwebtoken',
      '@types/node',
      '@types/nodemailer',
      '@types/pdfkit',
      '@types/uuid',
      'ts-node-dev',
      'typescript',
    ];

    it.each(required)('содержит %s', (dep) => {
      expect(pkg.devDependencies).toHaveProperty(dep);
    });

    it('каждая типизированная рантайм-зависимость имеет @types', () => {
      const typed = [
        'bcrypt',
        'cors',
        'express',
        'jsonwebtoken',
        'nodemailer',
        'pdfkit',
        'uuid',
      ];
      for (const dep of typed) {
        expect(pkg.devDependencies).toHaveProperty(`@types/${dep}`);
      }
    });

    it('typescript 5.x', () => {
      expect(pkg.devDependencies.typescript).toMatch(/^\^?5\./);
    });
  });

  describe('консистентность', () => {
    it('нет пересечения dependencies и devDependencies', () => {
      const overlap = Object.keys(pkg.dependencies).filter(
        (d) => d in pkg.devDependencies
      );
      expect(overlap).toEqual([]);
    });

    it('typescript в devDependencies, а не в dependencies', () => {
      expect(pkg.devDependencies).toHaveProperty('typescript');
      expect(pkg.dependencies).not.toHaveProperty('typescript');
    });
  });
});