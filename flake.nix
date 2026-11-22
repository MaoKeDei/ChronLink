{
  description = "ChronLink: Your last launcher.";

  nixConfig = {
    # No binary cache yet: our builds are not signed by the upstream project, and
    # trusting its key would silently substitute upstream artifacts.
    extra-substituters = [ ];
    extra-trusted-public-keys = [ ];
  };

  inputs = {
    nixpkgs.url = "github:nixos/nixpkgs?ref=nixos-unstable";
    rust-overlay = {
      url = "github:oxalica/rust-overlay";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    self.submodules = true;
  };

  outputs = inputs: (
    let
      legacyPackages = builtins.mapAttrs (system: pkgs:
        import inputs.nixpkgs {
          inherit system;
          overlays = [ (inputs.rust-overlay.overlays.default) ];
        }
      ) inputs.nixpkgs.legacyPackages;
    in
      {
        devShells = builtins.mapAttrs (system: pkgs: {
          default = pkgs.callPackage ./nix/devShell.nix { inherit inputs; };
        }) legacyPackages;
        packages = builtins.mapAttrs (system: pkgs: rec {
          default = chronlink-launcher;
          chronlink-launcher = pkgs.callPackage ./nix/package.nix { inherit inputs; };
        }) legacyPackages;
        homeModules = import ./nix/home-module.nix { inherit inputs legacyPackages; };
      }
  );
}
