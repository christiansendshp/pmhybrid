import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';

/**
 * Each route takes so many requests a minute from one client, 100 unless
 * `RATE_LIMIT_PER_MINUTE` says otherwise (Roadmap GAP-56, ADR-028). The limit is
 * counted before anything else is asked, so a request with no token spends it too.
 */
describe('request budget (e2e, Roadmap GAP-56)', () => {
  const before = process.env.RATE_LIMIT_PER_MINUTE;
  let app: INestApplication<App>;

  async function boot(limit: string) {
    process.env.RATE_LIMIT_PER_MINUTE = limit;
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
  }

  /** The status of each of `times` requests to one route, one after another. */
  async function statuses(times: number) {
    const answers: number[] = [];
    for (let sent = 0; sent < times; sent += 1) {
      answers.push((await request(app.getHttpServer()).get('/auth/me')).status);
    }
    return answers;
  }

  afterEach(async () => {
    // The files of a worker share the process environment (ADR-027).
    if (before === undefined) {
      delete process.env.RATE_LIMIT_PER_MINUTE;
    } else {
      process.env.RATE_LIMIT_PER_MINUTE = before;
    }
    await app.close();
  });

  it('answers 429 to the request after the number the variable names', async () => {
    await boot('2');

    expect(await statuses(3)).toEqual([401, 401, 429]);
  });

  it('takes 100 requests a minute to a route when the variable says nothing', async () => {
    await boot('');

    const answers = await statuses(101);

    expect(answers.indexOf(429)).toBe(100);
  });
});
