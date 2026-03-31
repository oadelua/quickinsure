import emailjs from '@emailjs/browser'

emailjs.init('LIYoavC9crps-uaZi')

export const sendOTPEmail = async (toEmail, toName, otpCode) => {
  try {
    await emailjs.send(
      'service_c0s2qox',
      'template_pieyevl',
      {
        to_email: toEmail,
        to_name: toName,
        otp_code: otpCode,
      }
    )
    return true
  } catch (error) {
    console.error('EmailJS error:', error)
    return false
  }
}