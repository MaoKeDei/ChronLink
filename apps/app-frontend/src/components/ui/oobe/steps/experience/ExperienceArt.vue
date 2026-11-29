<template>
    <svg
        class="block h-full w-full text-[var(--oobe-accent,var(--color-brand))]"
        viewBox="0 0 240 300"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
    >
        <rect width="240" height="300" fill="var(--surface-2)" />
        <circle cx="196" cy="52" r="58" fill="var(--color-brand-highlight)" opacity="0.5" />
        <circle cx="40" cy="252" r="70" fill="var(--surface-4)" opacity="0.6" />

        <!-- 新手：一颗星星加一条引导线 -->
        <rect x="28" y="96" width="88" height="64" rx="10" fill="var(--surface-4)" />
        <path
            d="M62 112l3.4 8.9L74 124l-8.6 3.4L62 136l-3.4-8.6L50 124l8.6-3.1z"
            fill="currentColor"
            opacity="0.85"
        />
        <rect x="44" y="142" width="56" height="4" rx="2" fill="var(--surface-5)" />
        <rect x="44" y="152" width="34" height="4" rx="2" fill="var(--surface-5)" />

        <!-- 熟练：一列短横线，表示已经熟悉的结构 -->
        <rect x="128" y="96" width="84" height="64" rx="10" fill="var(--surface-4)" />
        <rect x="142" y="110" width="52" height="4" rx="2" fill="var(--surface-5)" />
        <rect x="142" y="122" width="42" height="4" rx="2" fill="var(--surface-5)" />
        <rect x="142" y="134" width="48" height="4" rx="2" fill="var(--surface-5)" />
        <rect x="142" y="146" width="30" height="4" rx="2" fill="currentColor" opacity="0.6" />

        <path
            d="M62 176v18m0 0l-5-5m5 5l5-5"
            stroke="var(--surface-5)"
            stroke-width="2"
            stroke-linecap="round"
        />
        <rect x="28" y="206" width="184" height="10" rx="5" fill="var(--surface-4)" />
        <rect x="28" y="206" width="120" height="10" rx="5" fill="currentColor" opacity="0.35" />
        <rect x="28" y="228" width="184" height="10" rx="5" fill="var(--surface-4)" />
    </svg>
</template>
