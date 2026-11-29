import { defineMessages } from '@modrinth/ui'

/**
 * Crash diagnoses shared by the crash modal and the instance overview card.
 *
 * The rule engine reports a stable finding id; the mapping from that id to a
 * title/action pair lives here so both entry points stay in sync when a rule
 * is added or reworded.
 */
export const crashDiagnosisMessages = defineMessages({
    jvmArgumentsTitle: {
        id: 'app.minecraft-crash.diagnosis.jvm-arguments.title',
        defaultMessage: 'Possible issue: the JVM arguments are invalid',
    },
    jvmArgumentsAction: {
        id: 'app.minecraft-crash.diagnosis.jvm-arguments.action',
        defaultMessage:
            'You can try removing the JVM argument shown below from the instance settings, then launch again.',
    },
    javaTooNewTitle: {
        id: 'app.minecraft-crash.diagnosis.java-too-new.title',
        defaultMessage: 'Possible issue: the selected Java version is too new',
    },
    javaTooNewAction: {
        id: 'app.minecraft-crash.diagnosis.java-too-new.action',
        defaultMessage:
            'You can try selecting the Java major version required by this Minecraft and Mod loader version, then launch again.',
    },
    javaIncompatibleTitle: {
        id: 'app.minecraft-crash.diagnosis.java-incompatible.title',
        defaultMessage: 'Possible issue: the Java version is incompatible',
    },
    javaIncompatibleAction: {
        id: 'app.minecraft-crash.diagnosis.java-incompatible.action',
        defaultMessage:
            'You can try selecting the Java version requested in the error below, or using a compatible build of the affected Mod.',
    },
    java32BitTitle: {
        id: 'app.minecraft-crash.diagnosis.java-32bit.title',
        defaultMessage: 'Possible issue: 32-bit Java cannot allocate enough memory',
    },
    java32BitAction: {
        id: 'app.minecraft-crash.diagnosis.java-32bit.action',
        defaultMessage:
            'You can try installing and selecting a 64-bit Java runtime, then launch again.',
    },
    java11RequiredTitle: {
        id: 'app.minecraft-crash.diagnosis.java-11-required.title',
        defaultMessage: 'Possible issue: a Mod requires Java 11',
    },
    java11RequiredAction: {
        id: 'app.minecraft-crash.diagnosis.java-11-required.action',
        defaultMessage:
            'You can try selecting Java 11, or installing a build of the affected Mod that supports the current Java version.',
    },
    openJ9Title: {
        id: 'app.minecraft-crash.diagnosis.openj9.title',
        defaultMessage: 'Possible issue: OpenJ9 is not compatible with this instance',
    },
    openJ9Action: {
        id: 'app.minecraft-crash.diagnosis.openj9.action',
        defaultMessage:
            'You can try selecting a HotSpot-based Java runtime, such as the bundled Minecraft runtime or Eclipse Temurin.',
    },
    jdkRuntimeTitle: {
        id: 'app.minecraft-crash.diagnosis.jdk-runtime.title',
        defaultMessage: 'Possible issue: the selected JDK is not compatible',
    },
    jdkRuntimeAction: {
        id: 'app.minecraft-crash.diagnosis.jdk-runtime.action',
        defaultMessage:
            'You can try selecting a standard HotSpot Java runtime for this Minecraft version.',
    },
    forgeJavaTitle: {
        id: 'app.minecraft-crash.diagnosis.forge-java.title',
        defaultMessage: 'Possible issue: Forge is not compatible with the selected Java version',
    },
    forgeJavaAction: {
        id: 'app.minecraft-crash.diagnosis.forge-java.action',
        defaultMessage:
            'You can try using the Java version expected by this Forge release, or updating Forge.',
    },
    outOfMemoryTitle: {
        id: 'app.minecraft-crash.diagnosis.out-of-memory.title',
        defaultMessage: 'Possible issue: Minecraft ran out of memory',
    },
    outOfMemoryAction: {
        id: 'app.minecraft-crash.diagnosis.out-of-memory.action',
        defaultMessage:
            'You can try increasing the instance memory allocation, or removing memory-heavy Mods and resource packs.',
    },
    diskSpaceTitle: {
        id: 'app.minecraft-crash.diagnosis.disk-space.title',
        defaultMessage: 'Possible issue: the disk ran out of free space',
    },
    diskSpaceAction: {
        id: 'app.minecraft-crash.diagnosis.disk-space.action',
        defaultMessage:
            'Free space on the drive containing this instance, then launch Minecraft again.',
    },
    fileInUseTitle: {
        id: 'app.minecraft-crash.diagnosis.file-in-use.title',
        defaultMessage: 'Possible issue: another process is using a required file',
    },
    fileInUseAction: {
        id: 'app.minecraft-crash.diagnosis.file-in-use.action',
        defaultMessage:
            'Close the program named in the log, including other launchers, backup tools, or antivirus scans, then launch again.',
    },
    knownFailureTitle: {
        id: 'app.minecraft-crash.diagnosis.known-failure.title',
        defaultMessage: 'Possible issue: a specific launch problem was detected',
    },
    knownFailureAction: {
        id: 'app.minecraft-crash.diagnosis.known-failure.action',
        defaultMessage:
            'This is an automatic guess, not a guaranteed diagnosis. Open the log analysis for the full context before applying the suggested fix.',
    },
})

export const crashDiagnosisMap = {
    jvm_arguments: [
        crashDiagnosisMessages.jvmArgumentsTitle,
        crashDiagnosisMessages.jvmArgumentsAction,
    ],
    java_too_new: [crashDiagnosisMessages.javaTooNewTitle, crashDiagnosisMessages.javaTooNewAction],
    java_incompatible: [
        crashDiagnosisMessages.javaIncompatibleTitle,
        crashDiagnosisMessages.javaIncompatibleAction,
    ],
    java_32bit: [crashDiagnosisMessages.java32BitTitle, crashDiagnosisMessages.java32BitAction],
    java_11_required: [
        crashDiagnosisMessages.java11RequiredTitle,
        crashDiagnosisMessages.java11RequiredAction,
    ],
    openj9: [crashDiagnosisMessages.openJ9Title, crashDiagnosisMessages.openJ9Action],
    jdk_runtime: [crashDiagnosisMessages.jdkRuntimeTitle, crashDiagnosisMessages.jdkRuntimeAction],
    forge_java_incompatible: [
        crashDiagnosisMessages.forgeJavaTitle,
        crashDiagnosisMessages.forgeJavaAction,
    ],
    out_of_memory: [
        crashDiagnosisMessages.outOfMemoryTitle,
        crashDiagnosisMessages.outOfMemoryAction,
    ],
    disk_space: [crashDiagnosisMessages.diskSpaceTitle, crashDiagnosisMessages.diskSpaceAction],
    file_in_use: [crashDiagnosisMessages.fileInUseTitle, crashDiagnosisMessages.fileInUseAction],
} as const

export const crashDiagnosisFallback = [
    crashDiagnosisMessages.knownFailureTitle,
    crashDiagnosisMessages.knownFailureAction,
] as const

export type CrashDiagnosisFindingId = keyof typeof crashDiagnosisMap

export function crashDiagnosisFor(findingId: string) {
    return crashDiagnosisMap[findingId as CrashDiagnosisFindingId] ?? crashDiagnosisFallback
}
