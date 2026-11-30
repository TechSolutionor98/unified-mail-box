import { describe, it, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import { HostingerMailClient, HostingerApiError, validateLocalPart } from './hostinger-mail.client';

const httpError = (status: number, data: unknown) =>
  Object.assign(new Error(`Request failed with status code ${status}`), { isAxiosError: true, response: { status, data } });

describe('HostingerMailClient', () => {
  afterEach(() => mock.restoreAll());

  it('follows pagination until all items are fetched', async () => {
    const calls: any[] = [];
    mock.method(axios, 'request', async (cfg: any) => {
      calls.push(cfg);
      const page = Number(cfg.params.page);
      const data = page === 1 ? Array.from({ length: 100 }, (_, i) => ({ id: `o${i}` })) : [{ id: 'o100' }];
      return { data: { data, meta: { total: 101 } } };
    });

    const orders = await new HostingerMailClient('token-1234567890').listOrders({ domain: 'example.com' });
    assert.equal(orders.length, 101);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, 'https://developers.hostinger.com/api/mail/v1/orders');
    assert.equal(calls[0].params.domain, 'example.com');
    assert.equal(calls[0].headers.Authorization, 'Bearer token-1234567890');
  });

  it('findOrderForDomain prefers the active order for an exact domain match', async () => {
    mock.method(axios, 'request', async () => ({
      data: {
        data: [
          { id: 'a', status: 'suspended', domain: { name: 'example.com' } },
          { id: 'b', status: 'active', domain: { name: 'other.com' } },
          { id: 'c', status: 'active', domain: { name: 'Example.com' } }
        ]
      }
    }));
    const order = await new HostingerMailClient('token-1234567890').findOrderForDomain('example.com');
    assert.equal(order?.id, 'c');
  });

  it('createMailbox posts local_part and password to the order', async () => {
    let sent: any;
    mock.method(axios, 'request', async (cfg: any) => {
      sent = cfg;
      return { data: { id: 'mb1', address: 'info@example.com' } };
    });
    const mb = await new HostingerMailClient('token-1234567890').createMailbox('ord1', 'Info', 'S3cure-pass!');
    assert.equal(mb.id, 'mb1');
    assert.equal(sent.method, 'POST');
    assert.equal(sent.url, 'https://developers.hostinger.com/api/mail/v1/orders/ord1/mailboxes');
    assert.deepEqual(sent.data, { local_part: 'info', password: 'S3cure-pass!' });
  });

  it('maps Hostinger 401 to 502 so our frontend does not log the user out', async () => {
    mock.method(axios, 'request', async () => {
      throw httpError(401, { message: 'Unauthenticated' });
    });
    await assert.rejects(new HostingerMailClient('bad-token-12345').listOrders(), (err: any) => {
      assert.ok(err instanceof HostingerApiError);
      assert.equal(err.statusCode, 502);
      assert.equal(err.hostingerStatus, 401);
      return true;
    });
  });

  it('maps 422 validation errors to 400 with Hostinger field messages', async () => {
    mock.method(axios, 'request', async () => {
      throw httpError(422, { message: 'The given data was invalid.', errors: { password: ['Password is too weak.'] } });
    });
    await assert.rejects(new HostingerMailClient('token-1234567890').changeMailboxPassword('mb1', 'password123'), (err: any) => {
      assert.equal(err.statusCode, 400);
      assert.match(err.message, /Password is too weak/);
      return true;
    });
  });

  it('rejects invalid input before calling Hostinger', async () => {
    const spy = mock.method(axios, 'request', async () => ({ data: {} }));
    const client = new HostingerMailClient('token-1234567890');
    await assert.rejects(client.createMailbox('ord1', 'info', 'short'), /between 8 and 50/);
    assert.throws(() => validateLocalPart('.bad'), /Invalid mailbox name/);
    assert.throws(() => validateLocalPart('has space'), /Invalid mailbox name/);
    assert.equal(validateLocalPart(' John.Doe '), 'john.doe');
    assert.equal(spy.mock.callCount(), 0);
  });
});
