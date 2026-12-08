import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InstallButton } from './InstallButton';
import { UpdatePrompt } from './UpdatePrompt';
import { requestPersistentStorage } from './storage-persistence';
import { ThemeProvider } from '../theme/ThemeProvider';

afterEach(() => vi.unstubAllGlobals());

describe('UpdatePrompt', () => {
  it('PWA: stays out of the way when there is no new version', () => {
    render(<UpdatePrompt updateAvailable={false} onUpdate={() => undefined} />);

    expect(screen.queryByRole('status')).toBeNull();
  });

  it('PWA: announces a new version and updates only when the person taps the button', async () => {
    const onUpdate = vi.fn();
    render(<UpdatePrompt updateAvailable onUpdate={onUpdate} />);

    expect(screen.getByRole('status').textContent).toContain('Nova versão disponível');
    expect(onUpdate).not.toHaveBeenCalled();

    await userEvent.setup().click(screen.getByRole('button', { name: 'Atualizar' }));
    expect(onUpdate).toHaveBeenCalledOnce();
  });
});

describe('requestPersistentStorage', () => {
  it('PWA: asks the browser to keep the local data, so Android does not clear it', async () => {
    const persist = vi.fn(() => Promise.resolve(true));
    vi.stubGlobal('navigator', { storage: { persist } });

    expect(await requestPersistentStorage()).toBe(true);
    expect(persist).toHaveBeenCalledOnce();
  });

  it('PWA: a browser without the API, or one that refuses, is not an error', async () => {
    vi.stubGlobal('navigator', {});
    expect(await requestPersistentStorage()).toBe(false);

    vi.stubGlobal('navigator', { storage: { persist: () => Promise.reject(new Error('no')) } });
    expect(await requestPersistentStorage()).toBe(false);
  });
});

describe('InstallButton', () => {
  /** Renders the button inside a theme, as the app does. */
  function renderInstallButton() {
    return render(
      <ThemeProvider themeId="tema-a">
        <InstallButton />
      </ThemeProvider>,
    );
  }

  /** Fires the event Chrome sends when the app can be installed. */
  function fireInstallEvent(prompt = vi.fn(() => Promise.resolve())) {
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt,
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    });
    act(() => {
      window.dispatchEvent(event);
    });
    return { event, prompt };
  }

  it('PWA: is hidden until the browser says the app can be installed', () => {
    renderInstallButton();

    expect(screen.queryByRole('button', { name: 'Instalar app' })).toBeNull();
  });

  it('PWA: shows "Instalar app" after the event and opens the install dialog on tap', async () => {
    renderInstallButton();
    const { event, prompt } = fireInstallEvent();

    expect(event.defaultPrevented).toBe(true);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Instalar app' }));
    expect(prompt).toHaveBeenCalledOnce();
  });

  it('PWA: disappears once the app is installed', () => {
    renderInstallButton();
    fireInstallEvent();

    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });

    expect(screen.queryByRole('button', { name: 'Instalar app' })).toBeNull();
  });
});
