// Shared sample links belong to the person running the live test.
// Use the first path for the code example and the second for the formula-heavy page.
export function publicCases(value = process.env.GU_PUBLIC_CASES) {
  const paths = (value || 'app').split(',').map((x) => x.trim())
  if (
    paths.some((item) => !/^(?:app|share\/[a-f0-9]{12})$/.test(item)) ||
    new Set(paths).size !== paths.length
  )
    throw Error('GU_PUBLIC_CASES expects app or distinct public Gemini share paths, comma separated.')
  return paths
}
export function pairedCases(value = process.env.GU_PUBLIC_CASES) {
  const paths = publicCases(value).filter((item) => item !== 'app')
  if (paths.length !== 2)
    throw Error('Set GU_PUBLIC_CASES to two verified public Gemini share paths. See docs/功能与维护.md.')
  return paths
}
