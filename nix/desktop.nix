{
  inputs,
  makeDesktopItem,
  ...
}:
makeDesktopItem {
  categories = [ "Game" ];
  desktopName = "ChronLink";
  exec = "axolotl-launcher %f";
  icon = "${../apps/app/icons/icon.png}";
  mimeTypes = [
    "application/x-modrinth-modpack+zip"
    "application/x-axolotl-schematic"
    "x-scheme-handler/axolotl"
  ];
  name = "ChronLink";
  startupWMClass = "ChronLink";
  terminal = false;
  type = "Application";
}
