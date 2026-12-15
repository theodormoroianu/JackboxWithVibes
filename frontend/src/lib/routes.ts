export function isDisplayPath(pathname: string): boolean {
  return pathname === "/display" || pathname.startsWith("/display/");
}
