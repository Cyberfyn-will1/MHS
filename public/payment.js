/*
 * MHS payment request script
 * Author : Newton Paul
 * Project: Mengo Hub School (MHS)
 * Created: 2026-12-05
 * Purpose: Send a payment request to the school. No card details are handled
 *          here and no gateway is contacted: the bursar confirms the record.
 */
(function () {
  'use strict';

  function notify(message, type) {
    var box = document.getElementById('feedbackNotification') ||
              document.getElementById('notification');
    if (!box) { window.alert(message); return; }
    box.textContent = message;
    box.className = 'notification ' + (type || 'info');
    box.classList.remove('hidden');
    setTimeout(function () { box.classList.add('hidden'); }, 4000);
  }

  async function verifyPayment(event) {
    event.preventDefault();
    var input = document.getElementById('transactionId');
    var reference = input ? input.value.trim() : '';

    if (!reference) {
      notify('Enter the transaction reference from your payment message.', 'error');
      return;
    }

    var btnText = document.getElementById('verifyBtnText');
    var spinner = document.getElementById('verifySpinner');
    if (btnText) btnText.classList.add('hidden');
    if (spinner) spinner.classList.remove('hidden');

    try {
      var data = await MHS.api('/api/pay', {
        method: 'POST',
        body: {
          amount: 1000,
          method: 'manual',
          reference: reference
        }
      });
      notify(data.message || 'Payment request recorded.', 'success');
      if (input) input.value = '';
    } catch (error) {
      if (error.status === 401) {
        notify('Please sign in before sending a payment request.', 'error');
        setTimeout(function () { window.location.href = '/login'; }, 1500);
      } else {
        notify(error.message || 'Could not record the payment request.', 'error');
      }
    } finally {
      if (btnText) btnText.classList.remove('hidden');
      if (spinner) spinner.classList.add('hidden');
    }
  }

  window.verifyPayment = verifyPayment;
})();
