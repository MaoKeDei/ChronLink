{
  inputs,
  makeDesktopItem,
  ...
}:
makeDesktopItem {
  categories = [ "Game" ];
  desktopName = "ChronLink";
  exec = "chronlink-launcher %f";
  icon = "${../apps/app/icons/icon.png}";
  mimeTypes = [
    "application/x-modrinth-modpack+zip"
    "application/x-chronlink-schematic"
    "x-scheme-handler/chronlink"
  ];
  name = "ChronLink";
  startupWMClass = "ChronLink";
  terminal = false;
  type = "Application";
}
