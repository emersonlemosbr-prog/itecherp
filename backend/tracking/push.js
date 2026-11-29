(async () => {
  const button = document.getElementById('enable-push');
  const message = document.getElementById('push-message');
  const token = location.pathname.split('/')[2];
  const manifest = document.createElement('link');
  manifest.rel = 'manifest';
  manifest.href = `/acompanhamento/${encodeURIComponent(token)}/manifest.webmanifest`;
  document.head.append(manifest);

  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios && !standalone) {
    message.textContent = 'No iPhone/iPad (iOS 16.4 ou superior), abra no Safari, toque em Compartilhar → Adicionar à Tela de Início. Abra pelo ícone criado e ative as notificações.';
    return;
  }

  if (!isSecureContext || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    message.textContent = 'Este navegador não oferece notificações push. Abra este link HTTPS em um navegador compatível.';
    return;
  }

  function applicationKey(value) {
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
    return Uint8Array.from(atob(base64 + '='.repeat((4 - base64.length % 4) % 4)), c => c.charCodeAt(0));
  }

  let isSubscribed = false;
  function updateUi(active) {
    isSubscribed = active;
    button.disabled = false;
    if (active) {
      button.textContent = 'Desativar notificações desta OS';
      message.textContent = 'Notificações ativadas! Você receberá avisos sempre que o status deste reparo mudar.';
    } else {
      button.textContent = 'Ativar notificações desta OS';
      message.textContent = Notification.permission === 'denied'
        ? 'Notificações bloqueadas no navegador. Libere a permissão nas configurações para ativar.'
        : 'Receba atualizações desta OS mesmo com a aba fechada.';
    }
  }

  try {
    const response = await fetch('/api/public/push-key');
    if (!response.ok) throw Error('Não foi possível preparar as notificações. Recarregue a página.');
    const { publicKey } = await response.json();
    if (!publicKey) {
      message.textContent = 'Notificações push temporariamente indisponíveis (chaves VAPID não configuradas no servidor).';
      return;
    }

    await navigator.serviceWorker.register('/sw.js', { scope: '/acompanhamento/' });
    const registration = await navigator.serviceWorker.ready;

    const existingSub = await registration.pushManager.getSubscription();
    if (existingSub && Notification.permission === 'granted') {
      const statusRes = await fetch(
        `/api/public/service-order/${encodeURIComponent(token)}/subscriptions?endpoint=${encodeURIComponent(existingSub.endpoint)}`
      );
      if (statusRes.ok) {
        const statusData = await statusRes.json();
        updateUi(Boolean(statusData.subscribed));
      } else {
        updateUi(false);
      }
    } else {
      updateUi(false);
    }

    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        if (isSubscribed) {
          const currentSub = await registration.pushManager.getSubscription();
          if (currentSub) {
            await fetch(`/api/public/service-order/${encodeURIComponent(token)}/subscriptions`, {
              method: 'DELETE',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ endpoint: currentSub.endpoint }),
            });
          }
          updateUi(false);
          return;
        }

        message.textContent = 'Solicitando permissão ao navegador…';
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          throw Error(permission === 'denied'
            ? 'Notificações bloqueadas. Libere a permissão nas configurações do navegador e tente novamente.'
            : 'Permissão não concedida. Toque no botão quando desejar ativar.');
        }

        const subscription = await registration.pushManager.getSubscription() || await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: applicationKey(publicKey),
        });

        const saved = await fetch(`/api/public/service-order/${encodeURIComponent(token)}/subscriptions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(subscription),
        });
        if (!saved.ok) {
          const err = await saved.json().catch(() => ({}));
          throw Error(err.error || 'Não foi possível salvar a inscrição. Tente novamente.');
        }
        updateUi(true);
      } catch (error) {
        message.textContent = error.message;
        button.disabled = false;
      }
    });
  } catch (error) {
    message.textContent = error.message;
  }
})();
