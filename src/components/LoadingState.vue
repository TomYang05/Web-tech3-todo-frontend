<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

defineProps<{ label: string }>()

/** Ab hier gilt das Laden als langsam und die Seite erklärt, warum. */
const SLOW_AFTER_MS = 4000

const slow = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

onMounted(() => {
  timer = setTimeout(() => (slow.value = true), SLOW_AFTER_MS)
})
onUnmounted(() => clearTimeout(timer))
</script>

<template>
  <div class="state-message" role="status">
    <span class="spinner" aria-hidden="true"></span>
    <p>{{ label }}</p>
    <!-- Render legt das kostenlose Backend nach 15 Minuten schlafen, das Aufwachen dauert -->
    <p v-if="slow" class="slow-hint">
      Das Backend wacht gerade auf. Im kostenlosen Plan von Render kann das bis zu zwei Minuten
      dauern, danach geht es schnell.
    </p>
  </div>
</template>

<style scoped>
.slow-hint {
  max-width: 26rem;
  margin: 0.75rem auto 0;
  font-size: 0.9rem;
}
</style>
