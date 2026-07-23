/// <reference path="../.astro/types.d.ts" />

declare namespace App {
  interface Locals {
    membre: {
      id: number;
      nom: string;
      email: string;
      role: string;
      statut: string;
    } | null;
  }
}
