import { shareUrl } from '../src/backup';

describe('the address given to the share sheet', () => {
  it('leaves a file address alone, so its spaces are not encoded twice', () => {
    const uri = 'file:///var/mobile/Documents/backup/MidiBed%20settings%20backup.json';
    expect(shareUrl(uri)).toBe(uri);
    expect(shareUrl(uri)).not.toContain('%25');
  });
  it('turns a plain path into an address', () => {
    expect(shareUrl('/var/mobile/Documents/recordings/MidiBed take 1.mid')).toBe('file:///var/mobile/Documents/recordings/MidiBed%20take%201.mid');
  });
});
