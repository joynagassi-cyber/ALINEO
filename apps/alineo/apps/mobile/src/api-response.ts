/**
 * Read an API response without assuming every route answers with JSON.
 * Plain-text 404s, proxy HTML pages and empty bodies must not surface as
 * JSON parse errors or untranslated server copy in the French interface.
 */
export type ApiErrorCode =
  | "INVALID_REQUEST"
  | "AUTHENTICATION_REQUIRED"
  | "PERMISSION_DENIED"
  | "RESOURCE_NOT_FOUND"
  | "STATE_CONFLICT"
  | "PAYLOAD_TOO_LARGE"
  | "VALIDATION_FAILED"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR"
  | "UPSTREAM_FAILURE"
  | "SERVICE_UNAVAILABLE";

const errorCodes: Record<number, ApiErrorCode> = {
  400: "INVALID_REQUEST",
  401: "AUTHENTICATION_REQUIRED",
  403: "PERMISSION_DENIED",
  404: "RESOURCE_NOT_FOUND",
  409: "STATE_CONFLICT",
  413: "PAYLOAD_TOO_LARGE",
  422: "VALIDATION_FAILED",
  429: "RATE_LIMITED",
  500: "INTERNAL_ERROR",
  502: "UPSTREAM_FAILURE",
  503: "SERVICE_UNAVAILABLE",
};

const localizedByCode: Record<ApiErrorCode, string> = {
  INVALID_REQUEST: "La demande est incomplète ou invalide. Vérifiez les informations et réessayez.",
  AUTHENTICATION_REQUIRED:
    "Votre session a expiré ou vous n’êtes pas connecté. Reconnectez-vous pour continuer.",
  PERMISSION_DENIED: "Cette action n’est pas autorisée. Vérifiez les permissions de la connexion.",
  RESOURCE_NOT_FOUND: "L’élément demandé est introuvable. Actualisez la page puis réessayez.",
  STATE_CONFLICT: "L’état a changé. Actualisez les données avant de réessayer.",
  PAYLOAD_TOO_LARGE: "Le fichier est trop volumineux. Réduisez sa taille puis réessayez.",
  VALIDATION_FAILED:
    "Les informations saisies ne sont pas valides. Vérifiez les champs et réessayez.",
  RATE_LIMITED: "Trop de demandes ont été envoyées. Patientez un instant puis réessayez.",
  INTERNAL_ERROR: "Le service Alineo a rencontré une erreur. Réessayez dans un instant.",
  UPSTREAM_FAILURE:
    "Un service externe n’a pas répondu correctement. Vérifiez la connexion puis réessayez.",
  SERVICE_UNAVAILABLE:
    "Cette fonction est momentanément indisponible. Vérifiez sa configuration ou réessayez plus tard.",
};

function isApiErrorCode(value: unknown): value is ApiErrorCode {
  return typeof value === "string" && Object.hasOwn(localizedByCode, value);
}

function localizeServerMessage(message: string, code: ApiErrorCode): string {
  const normalized = message.trim().toLocaleLowerCase("en");
  if (/^(?:request is too large; )?pdfs must be 10 mb or smaller$/.test(normalized))
    return "Le PDF doit peser 10 Mo ou moins.";
  if (/^choose a pdf file$/.test(normalized)) return "Choisissez un fichier PDF.";
  if (
    /^(?:choose a )?pdfs? (?:of )?(?:10 mb or smaller|must be 10 mb or smaller)$/.test(normalized)
  )
    return "Choisissez un PDF de 10 Mo ou moins.";
  if (/^pdfs must have 500 pages or fewer$/.test(normalized))
    return "Le PDF doit contenir 500 pages ou moins.";
  if (/^access key is incorrect$/.test(normalized))
    return "Cette clé d’accès est incorrecte. Vérifiez-la puis réessayez.";
  if (
    /^(?:sign in to alineo|authentication required\.?|session expired\. sign in again\.)$/.test(
      normalized,
    )
  )
    return "Votre session Alineo a expiré. Reconnectez-vous pour continuer.";
  if (/^google is disconnected(?:\. reconnect before approving this action\.)?$/.test(normalized))
    return "Google n’est plus connecté. Reconnectez votre compte dans Applications.";
  if (/google.*(?:session expired|sign-in expired|sign in expired)/.test(normalized))
    return "Votre connexion Google a expiré. Reconnectez votre compte dans Applications.";
  if (/^file not found(?: in private storage)?$/.test(normalized))
    return "Ce fichier est introuvable. Actualisez la liste puis réessayez.";
  if (/document link expired/.test(normalized))
    return "Ce lien de document a expiré. Actualisez l’espace puis réessayez.";
  if (/too many requests|too many (?:sign-in|signup|connection) attempts/.test(normalized))
    return localizedByCode.RATE_LIMITED;
  if (/computer|desktop session|docker|e2b desktop/.test(normalized))
    return "L’ordinateur de l’assistant est momentanément indisponible. Vérifiez son état puis réessayez.";
  if (/browser|navigation/.test(normalized))
    return "La session du navigateur est indisponible. Réessayez ou vérifiez sa configuration.";
  if (/google|gmail/.test(normalized))
    return "Google n’a pas pu traiter cette demande. Vérifiez la connexion et les autorisations puis réessayez.";
  if (/composio|connector/.test(normalized))
    return "Ce connecteur n’est pas disponible ou configuré. Vérifiez Applications puis réessayez.";
  if (/model|provider|api key|ag-ui|intelligence/.test(normalized))
    return "Alineo ne peut pas utiliser le modèle demandé. Vérifiez le fournisseur et sa configuration dans Applications.";
  if (/knowledge base|catalogue|supabase|search model/.test(normalized))
    return "La bibliothèque n’est pas disponible. Vérifiez sa configuration puis actualisez le catalogue.";
  if (
    /^(?:adresse e-mail|saisissez |trop de tentatives|impossible de créer|la connexion par e-mail|le service de connexion|la bibliothèque privée|la question doit|source de bibliothèque|le modèle de recherche|la recherche dans|supabase a renvoyé)/i.test(
      message.trim(),
    )
  )
    return message;
  return localizedByCode[code];
}

export async function fetchApiResponse(
  url: string,
  init?: RequestInit,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  try {
    return await fetcher(url, init);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw new Error(
      "Impossible de contacter le serveur Alineo. Vérifiez votre connexion puis réessayez.",
    );
  }
}

export async function readApiPayload<T>(response: Response, fallback?: string): Promise<T> {
  const text = await response.text();
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = undefined;
  }
  if (!response.ok) {
    const body = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
    const errorValue = body.error;
    const message =
      typeof errorValue === "string"
        ? errorValue
        : errorValue && typeof errorValue === "object" && "message" in errorValue
          ? String((errorValue as { message: unknown }).message)
          : typeof body.message === "string"
            ? body.message
            : undefined;
    const code = isApiErrorCode(body.code) ? body.code : errorCodes[response.status];
    if (message) throw new Error(localizeServerMessage(message, code ?? "UPSTREAM_FAILURE"));
    if (fallback) throw new Error(fallback);
    if (code) throw new Error(localizedByCode[code]);
    throw new Error(`La requête a échoué (${response.status}).`);
  }
  if (payload === undefined)
    throw new Error(`Le serveur a renvoyé une réponse illisible (${response.status}).`);
  return payload as T;
}
