/**
 * Basic Unit Tests
 * 
 * @fileoverview Simple tests to verify Jest setup
 */

describe('Basic Test Suite', () => {
  it('should pass basic arithmetic test', () => {
    expect(2 + 2).toBe(4);
  });

  it('should handle async operations', async () => {
    const delay = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));
    await delay(10);
    expect(true).toBe(true);
  });

  it('should test object equality', () => {
    const obj = { name: 'test', value: 123 };
    expect(obj).toEqual({ name: 'test', value: 123 });
  });
});
