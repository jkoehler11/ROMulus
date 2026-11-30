/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * Whether the source a plugin came from publishes a newer version.
 *
 * `note` carries why a check could not be made: the plugin was installed
 * without a URL, or its source answered with something unusable. It is said
 * rather than raised, because a plugin whose home is down is still installed
 * and still works.
 */
export type PluginUpdateSchema = {
    id: string;
    installed_version: string;
    latest_version?: (string | null);
    update_available?: boolean;
    note?: (string | null);
};
