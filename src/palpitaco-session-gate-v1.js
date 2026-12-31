import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth, authReady } from "./services/firebase.js";
import { loginAnonymous } from "./services/auth.js";
import { bootstrapAuthorizedAccess, closeAuthoritativeAccess } from "./services/accessFlow.js";

const PRODUCTS = new Set(["milhar-prime", "loterias"]);
const GUEST_KEY = "pp_public_guest_v1";

let loggingOut = false;

export async function logoutPalpitacoProduct() {
    if (loggingOut) return;
    loggingOut = true;

    try {
        await authReady;

        if (auth.currentUser && !auth.currentUser.isAnonymous) {
            try {
                await closeAuthoritativeAccess();
            } catch (error) {
                console.warn("Access close:", error);
            }
        }

        window.sessionStorage.removeItem(GUEST_KEY);
        await signOut(auth);
        window.location.replace("/");
    } catch (error) {
        loggingOut = false;
        throw error;
    }
}

export async function mountPalpitacoProduct(product, mount) {
    if (!PRODUCTS.has(product)) {
        throw new Error("Produto invalido.");
    }

    const login = () => {
        window.location.replace(
            "/login?product=" + encodeURIComponent(product)
        );
    };

    let cleanup = null;
    let revision = 0;

    const unmount = () => {
        if (typeof cleanup === "function") {
            cleanup();
        }
        cleanup = null;
    };

    const guestSelected = () =>
        window.sessionStorage.getItem(GUEST_KEY) === "1";

    await authReady;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
        if (loggingOut) return; const current = ++revision;

        unmount();

        try {
            if (!user && guestSelected()) {
                user = await loginAnonymous();
            }

            if (current !== revision) return;

            if (!user) {
                login();
                return;
            }

            if (user.isAnonymous) {
                if (!guestSelected()) {
                    login();
                    return;
                }
            } else {
                const result = await bootstrapAuthorizedAccess();

                if (current !== revision) return;

                if (
                    result?.state !== "AUTHORIZED" ||
                    result?.accessGranted !== true
                ) {
                    login();
                    return;
                }
            }

            if (current !== revision) return;

            cleanup = mount();

        } catch (error) {
            if (current !== revision) return;

            unmount();
            console.error("Palpitaco access:", error);

            const root = document.getElementById("root");

            if (root) {
                root.textContent =
                    "Nao foi possivel validar seu acesso. Retorne ao portal.";

                const link = document.createElement("a");
                link.href = "/";
                link.textContent = " Voltar ao portal";
                link.style.color = "#d4af37";
                root.appendChild(link);
            }
        }
    });

    window.addEventListener("pagehide", () => {
        revision++;
        unsubscribe();
        unmount();
    }, { once: true });
}