const normalizePhone = (value) => {
  if (typeof value !== 'string') return null;
  const phone = value.replace(/[\s().-]/g, '');
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null;
};

class PhoneVerificationError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

const postToTwilio = async (endpoint, parameters) => {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID } = process.env;
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_VERIFY_SERVICE_SID) {
    throw new PhoneVerificationError('SMS_NOT_CONFIGURED');
  }

  const url = `https://verify.twilio.com/v2/Services/${encodeURIComponent(TWILIO_VERIFY_SERVICE_SID)}/${endpoint}`;
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams(parameters),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new PhoneVerificationError('SMS_UNAVAILABLE');
  }

  let result;
  try {
    result = await response.json();
  } catch {
    throw new PhoneVerificationError('SMS_UNAVAILABLE');
  }

  if (!response.ok) {
    throw new PhoneVerificationError(response.status === 429
      ? 'SMS_RATE_LIMITED'
      : response.status >= 500
        ? 'SMS_UNAVAILABLE'
        : 'SMS_REJECTED');
  }

  return result;
};

const sendVerificationCode = async (phone) => {
  const result = await postToTwilio('Verifications', { To: phone, Channel: 'sms' });
  if (result.status !== 'pending') {
    throw new PhoneVerificationError('SMS_UNAVAILABLE');
  }
};

const verifyPhoneCode = async (phone, code) => {
  const result = await postToTwilio('VerificationCheck', { To: phone, Code: code });
  return result.status === 'approved' && result.valid === true;
};

module.exports = {
  PhoneVerificationError,
  normalizePhone,
  sendVerificationCode,
  verifyPhoneCode,
};
