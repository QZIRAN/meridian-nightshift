function countRules(issues) {
  const counts = new Map();
  for (const {rule} of issues) {
    if (typeof rule === 'string' && /^[a-zA-Z0-9_.-]+:[a-zA-Z0-9_.-]+$/.test(rule)) {
      counts.set(rule, (counts.get(rule) ?? 0) + 1);
    }
  }
  return Object.fromEntries(counts);
}

async function sampleRules(project, getJson) {
  try {
    const response = await getJson('/api/issues/search', {
      componentKeys: project, branch: 'main', resolved: 'false', ps: 20
    });
    return countRules(response.issues.slice(0, 20));
  } catch {
    return null;
  }
}

// Pin the ID as a string. A new analysis can target the same Git commit.
export async function latestMainAnalysisId(project, commit, getJson) {
  const response = await getJson('/api/project_analyses/search', { project, branch: 'main', ps: 1 });
  if (!Array.isArray(response?.analyses)) return undefined;
  const latest = response.analyses[0];
  if (typeof commit !== 'string' || !/^[a-f0-9]{40}$/.test(commit) || latest?.revision !== commit) return undefined;
  if (typeof latest.key !== 'string' || !/^[\w-]{1,128}$/.test(latest.key)) return undefined;
  return latest.key;
}

export async function inspectGate(project, commit, getJson) {
  try {
    const analysisId = await latestMainAnalysisId(project, commit, getJson);
    if (!analysisId) {
      return { status: 'UNVERIFIED', releasable: false, reason: 'No matching analysis' };
    }

    const projectStatusResponse = await getJson('/api/qualitygates/project_status', {
      analysisId
    });

    if (!projectStatusResponse || !projectStatusResponse.projectStatus) {
      return { status: 'UNVERIFIED', releasable: false, reason: 'Project status data missing' };
    }

    const projectStatus = projectStatusResponse.projectStatus;
    const status = projectStatus.status;

    if (status === 'ERROR') {
      const failedMetrics = (Array.isArray(projectStatus.conditions) ? projectStatus.conditions : [])
        .filter(cond => cond?.status === 'ERROR')
        .map(cond => cond.metricKey).filter(key => typeof key === 'string' && /^\w{1,128}$/.test(key));

      const ruleCounts = await sampleRules(project, getJson);

      return {
        status,
        releasable: false,
        analysisId,
        failedMetrics,
        ruleCounts
      };
    }

    if (status !== 'OK') {
      return { status: ['WARN','NONE'].includes(status) ? status : 'UNVERIFIED',
        releasable: false, analysisId };
    }
    if (projectStatus.ignoredConditions !== undefined && projectStatus.ignoredConditions !== false) {
      return {status: 'UNVERIFIED', releasable: false, analysisId, reason: 'Some gate conditions may be ignored'};
    }
    if (!Array.isArray(projectStatus.conditions) || !projectStatus.conditions.length ||
        projectStatus.conditions.some(condition => condition?.status !== 'OK')) {
      return { status: 'UNVERIFIED', releasable: false, reason: 'Missing or inconsistent conditions' };
    }
    return {
      status: 'OK',
      releasable: true,
      analysisId,
      failedMetrics: [],
      ruleCounts: {}
    };
  } catch (error) {
    if (error?.status === 404) return { status: 'UNVERIFIED', releasable: false, reason: 'SonarCloud resource unavailable (404)' };
    return { status: 'UNVERIFIED', releasable: false };
  }
}
