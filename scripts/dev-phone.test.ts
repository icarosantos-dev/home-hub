import { describe, expect, it } from 'vitest';
import { buildTunnelArgs } from './dev-phone';

describe('buildTunnelArgs', () => {
  it('GER-02: builds the quick tunnel command restricted to the allowed e-mail', () => {
    const args = buildTunnelArgs({ port: 5173, allowedMail: 'membro-a@example.com' });

    expect(args).toEqual([
      'tunnel',
      '--url',
      'http://localhost:5173',
      '--allowed-mail',
      'membro-a@example.com',
    ]);
  });

  it('GER-02: refuses to open an unprotected tunnel when the e-mail is missing', () => {
    expect(() => buildTunnelArgs({ port: 5173, allowedMail: '' })).toThrow(
      'DEV_TUNNEL_ALLOWED_MAIL',
    );
  });

  it('GER-02: never echoes the e-mail in the error message', () => {
    expect(() => buildTunnelArgs({ port: 5173, allowedMail: 'sem-arroba' })).not.toThrow(
      /sem-arroba/,
    );
  });

  it('GER-02: rejects an invalid e-mail naming only the key', () => {
    expect(() => buildTunnelArgs({ port: 5173, allowedMail: 'sem-arroba' })).toThrow(
      'DEV_TUNNEL_ALLOWED_MAIL',
    );
  });
});
