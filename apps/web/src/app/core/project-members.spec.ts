import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectMembers } from './project-members.js';
import { ProjectMember, ProjectsService } from './projects.service.js';

const ANA = { id: 'm1', actorId: 'a1' } as ProjectMember;
const CARLA = { id: 'm2', actorId: 'a2' } as ProjectMember;

/** An answer the test gives when it wants to. */
function held() {
  let give!: (members: ProjectMember[]) => void;
  let refuse!: (error: Error) => void;
  const answer = new Promise<ProjectMember[]>((resolve, reject) => {
    give = resolve;
    refuse = reject;
  });
  return { answer, give, refuse };
}

describe('ProjectMembers (Roadmap GAP-57)', () => {
  let listMembers: ReturnType<typeof vi.fn>;
  let members: ProjectMembers;

  beforeEach(() => {
    listMembers = vi.fn().mockResolvedValue([ANA]);
    TestBed.configureTestingModule({
      providers: [ProjectMembers, { provide: ProjectsService, useValue: { listMembers } }],
    });
    members = TestBed.inject(ProjectMembers);
  });

  it('makes one request for two who ask while it is on its way', async () => {
    await Promise.all([members.load('p1'), members.load('p1')]);

    expect(listMembers).toHaveBeenCalledTimes(1);
  });

  it('shows the answer in the list by the time the one who asked goes on', async () => {
    await members.load('p1');

    expect(members.list()).toEqual([ANA]);
  });

  it('asks again once the earlier request was answered', async () => {
    await members.load('p1');
    await members.load('p1');

    expect(listMembers).toHaveBeenCalledTimes(2);
  });

  it('does not hand the request of one project to who asks for another', async () => {
    await Promise.all([members.load('p1'), members.load('p2')]);

    expect(listMembers.mock.calls).toEqual([['p1'], ['p2']]);
  });

  it('keeps the answer made after a change when the earlier one arrives late', async () => {
    const before = held();
    const after = held();
    listMembers.mockReturnValueOnce(before.answer).mockReturnValueOnce(after.answer);

    const first = members.load('p1');
    const second = members.reload('p1');
    after.give([ANA, CARLA]);
    before.give([ANA]);
    await Promise.all([first, second]);

    expect(members.list()).toEqual([ANA, CARLA]);
  });

  it('passes a failure on to who asked and asks again the next time', async () => {
    const failed = held();
    listMembers.mockReturnValueOnce(failed.answer);

    const first = members.load('p1');
    failed.refuse(new Error('500'));

    await expect(first).rejects.toThrow('500');
    await expect(members.load('p1')).resolves.toEqual([ANA]);
  });
});
