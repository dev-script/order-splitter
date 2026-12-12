import {
  AppError,
  NotFoundError,
  PayloadTooLargeError,
  UnsupportedMediaTypeError,
  ValidationError,
} from '../../src/utils/errors';

describe('ValidationError', () => {
  it('is a 400 AppError carrying its details', () => {
    const details = [{ path: 'amount', message: 'must be positive' }];
    const error = new ValidationError('Invalid request', details);

    expect(error).toBeInstanceOf(AppError);
    expect(error).toBeInstanceOf(Error);
    expect(error.statusCode).toBe(400);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.message).toBe('Invalid request');
    expect(error.details).toEqual(details);
    expect(error.name).toBe('ValidationError');
  });
});

describe('NotFoundError', () => {
  it('is a 404 AppError naming the missing resource', () => {
    const error = new NotFoundError('Order', 'abc-123');

    expect(error).toBeInstanceOf(AppError);
    expect(error.statusCode).toBe(404);
    expect(error.code).toBe('NOT_FOUND');
    expect(error.message).toBe("Order 'abc-123' not found");
    expect(error.details).toEqual([]);
    expect(error.name).toBe('NotFoundError');
  });
});

describe.each([
  [PayloadTooLargeError, 413, 'PAYLOAD_TOO_LARGE'],
  [UnsupportedMediaTypeError, 415, 'UNSUPPORTED_MEDIA_TYPE'],
])('%p', (ErrorClass, statusCode, code) => {
  it(`is a ${statusCode} AppError with code ${code}`, () => {
    const error = new ErrorClass('Request body problem');

    expect(error).toBeInstanceOf(AppError);
    expect(error.statusCode).toBe(statusCode);
    expect(error.code).toBe(code);
    expect(error.details).toEqual([]);
    expect(error.name).toBe(ErrorClass.name);
  });
});
