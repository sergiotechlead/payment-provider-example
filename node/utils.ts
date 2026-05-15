export const randomString = () => {
  return (
    Math.random().toString(36).substring(2, 15) + Date.now().toString(36)
  )
}

export const randomUrl = () => {
  return `https://${randomString()}.com`
}

export const luhn = (number: string): boolean => {
  const digits = number
    .replace(/\D/g, '')
    .split('')
    .reverse()
    .map(Number)

  const sum = digits.reduce((acc, d, i) => {
    let digit = d

    if (i % 2 === 1) {
      digit *= 2
      if (digit > 9) digit -= 9
    }

    return acc + digit
  }, 0)

  return sum % 10 === 0
}
