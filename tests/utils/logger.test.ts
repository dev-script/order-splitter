import { ConsoleLogger } from '../../src/utils/logger';

describe('ConsoleLogger', () => {
  let log: jest.SpyInstance;
  let error: jest.SpyInstance;

  beforeEach(() => {
    log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('writes info lines to standard output', () => {
    new ConsoleLogger().info('GET /health 200 1.00ms');

    expect(log).toHaveBeenCalledWith('GET /health 200 1.00ms');
  });

  it('writes errors to standard error, with the error object so its stack is kept', () => {
    const failure = new Error('boom');

    new ConsoleLogger().error('Unhandled error', failure);

    expect(error).toHaveBeenCalledWith('Unhandled error', failure);
  });

  it('writes an error message on its own when there is no error object', () => {
    new ConsoleLogger().error('Shutdown timed out');

    expect(error).toHaveBeenCalledWith('Shutdown timed out');
  });
});
