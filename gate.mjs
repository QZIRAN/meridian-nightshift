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

export async function inspectGate(project, commit, getJson) {
  try {
    const analysesResponse = await getJson('/api/project_analyses/search', {
      project,
      branch: 'main',
      ps: 1
    });

    if (!Array.isArray(analysesResponse?.analyses) || !analysesResponse.analyses[0]) {
      return { status: 'UNVERIFIED', releasable: false, reason: 'No matching analysis' };
    }

    const analysis = analysesResponse.analyses[0];

    if (typeof analysis.key !== 'string' || !/^[\w-]{1,128}$/.test(analysis.key) || !/^[a-f0-9]{40}$/.test(commit) || analysis.revision !== commit) {
      return { status: 'UNVERIFIED', releasable: false, reason: 'No matching analysis' };
    }

    const projectStatusResponse = await getJson('/api/qualitygates/project_status', {
      analysisId: analysis.key
    });

    if (!projectStatusResponse || !projectStatusResponse.projectStatus) {
      return { status: 'UNVERIFIED', releasable: false, reason: 'Project status data missing' };
    }

    const projectStatus = projectStatusResponse.projectStatus;
    const status = projectStatus.status;

    if (status === 'ERROR') {
      const failedMetrics = (Array.isArray(projectStatus.conditions) ? projectStatus.conditions : [])
        .filter(cond => cond?.status === 'ERROR')
        .map(cond => cond.metricKey).filter(key => typeof key === 'string' && /^[a-zA-Z0-9_]{1,128}$/.test(key));

      const ruleCounts = await sampleRules(project, getJson);

      return {
        status,
        releasable: false,
        analysisId: analysis.key,
        failedMetrics,
        ruleCounts
      };
    }

    if (status !== 'OK') {
      return { status: ['WARN','NONE'].includes(status) ? status : 'UNVERIFIED',
        releasable: false, analysisId: analysis.key };
    }
    if (!Array.isArray(projectStatus.conditions) || !projectStatus.conditions.length ||
        projectStatus.conditions.some(condition => condition?.status !== 'OK')) {
      return { status: 'UNVERIFIED', releasable: false, reason: 'Missing or inconsistent conditions' };
    }
    return {
      status: 'OK',
      releasable: true,
      analysisId: analysis.key,
      failedMetrics: [],
      ruleCounts: {}
    };
  } catch (error) {
    if (error?.status === 404) return { status: 'UNVERIFIED', releasable: false, reason: 'SonarCloud resource unavailable (404)' };
    return { status: 'UNVERIFIED', releasable: false };
  }
}
