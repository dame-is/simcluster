/**
 * Whether the circles walking Home's floor (Roamers.svelte) are being
 * pointed out: while the count of who is active in the cluster is pointed at
 * or reached with Tab in a menu of who is around (ActiveNow.svelte), or
 * pointed at on the button the menu opens from (ActiveLine.svelte), they
 * light up in the colour of its dot, so it can be seen that they are the same
 * number.
 */
export const roaming = $state({ lit: false });
